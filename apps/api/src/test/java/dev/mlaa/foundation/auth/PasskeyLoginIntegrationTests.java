package dev.mlaa.foundation.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.webauthn4j.data.AttestationConveyancePreference;
import com.webauthn4j.data.AuthenticatorSelectionCriteria;
import com.webauthn4j.data.PublicKeyCredentialCreationOptions;
import com.webauthn4j.data.PublicKeyCredentialParameters;
import com.webauthn4j.data.PublicKeyCredentialRequestOptions;
import com.webauthn4j.data.PublicKeyCredentialRpEntity;
import com.webauthn4j.data.PublicKeyCredentialType;
import com.webauthn4j.data.PublicKeyCredentialUserEntity;
import com.webauthn4j.data.ResidentKeyRequirement;
import com.webauthn4j.data.UserVerificationRequirement;
import com.webauthn4j.data.attestation.statement.COSEAlgorithmIdentifier;
import com.webauthn4j.data.client.Origin;
import com.webauthn4j.data.client.challenge.DefaultChallenge;
import com.webauthn4j.test.authenticator.webauthn.PackedAuthenticator;
import com.webauthn4j.test.authenticator.webauthn.WebAuthnAuthenticatorAdaptor;
import com.webauthn4j.test.client.ClientPlatform;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 가입 → 패스키 등록 → 로그인 → 내 계정 → 로그아웃을 끝에서 끝까지 — 소프트웨어 인증 기기가 진짜 서명을 만든다.
 *
 * <p>시험은 화면이 하는 그대로 한다: 서버가 준 선택지(JSON)를 인증 기기에 넘기고, 기기가 만든 결과를 JSON으로 되돌린다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class PasskeyLoginIntegrationTests {

  private static final Pattern DIGITS = Pattern.compile("[0-9]{6}");
  private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
  private static final Base64.Decoder B64D = Base64.getUrlDecoder();
  private static final String CONSENTS =
      """
      [{"item":"이용약관 동의","legal_version":1,"choice":"동의"},
       {"item":"개인정보 처리방침 고지 확인","choice":"동의"}]
      """;

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private final JsonMapper json = JsonMapper.builder().build();

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    outbox.clear();
  }

  /** 사람의 기기 하나 — 시험마다 새것 */
  private ClientPlatform device() {
    return new ClientPlatform(
        new Origin(auth.allowedOrigins().get(0)),
        new WebAuthnAuthenticatorAdaptor(new PackedAuthenticator()));
  }

  private MockHttpServletRequestBuilder write(String path, String body) {
    return post(path)
        .with(csrf())
        .header("Idempotency-Key", UUID.randomUUID().toString())
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private JsonNode body(ResultActions result) throws Exception {
    return json.readTree(result.andReturn().getResponse().getContentAsString());
  }

  /** 가입해서 등록 코드를 받는다 */
  private JsonNode signup(String email) throws Exception {
    outbox.clear();
    JsonNode sent =
        body(
            mvc.perform(
                    write(
                        "/api/v1/auth/email-codes",
                        "{\"purpose\":\"가입\",\"email\":\"" + email + "\"}"))
                .andExpect(status().isAccepted()));
    Matcher matcher = DIGITS.matcher(outbox.messages().get(0).body());
    assertThat(matcher.find()).isTrue();
    String flow = sent.path("flow_token").asString();
    JsonNode verified =
        body(
            mvc.perform(
                    write(
                        "/api/v1/auth/email-codes/verify",
                        "{\"flow_token\":\"" + flow + "\",\"code\":\"" + matcher.group() + "\"}"))
                .andExpect(status().isOk()));
    return body(
        mvc.perform(
                write(
                    "/api/v1/auth/signup",
                    """
                    {"email":"%s","organization_name":"시연 조직","display_name":"민기","flow_token":"%s",
                     "email_code_id":"%s","age_confirmed":true,"consents":%s}
                    """
                        .formatted(
                            email,
                            flow,
                            verified.path("email_code_ids").get(0).asString(),
                            CONSENTS)))
            .andExpect(status().isCreated()));
  }

  private JsonNode registrationOptions(String code) throws Exception {
    return body(
        mvc.perform(
                write("/api/v1/auth/passkeys/options", "{\"activation_code\":\"" + code + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.ceremony_id").isString())
            .andExpect(jsonPath("$.expires_at").isString()));
  }

  /** 기기가 패스키를 만든다 — 서버가 준 선택지로 */
  private String created(ClientPlatform device, JsonNode publicKey) {
    var credential =
        device.create(
            new PublicKeyCredentialCreationOptions(
                new PublicKeyCredentialRpEntity(
                    publicKey.path("rp").path("id").asString(),
                    publicKey.path("rp").path("name").asString()),
                new PublicKeyCredentialUserEntity(
                    B64D.decode(publicKey.path("user").path("id").asString()),
                    publicKey.path("user").path("name").asString(),
                    publicKey.path("user").path("displayName").asString()),
                new DefaultChallenge(B64D.decode(publicKey.path("challenge").asString())),
                List.of(
                    new PublicKeyCredentialParameters(
                        PublicKeyCredentialType.PUBLIC_KEY, COSEAlgorithmIdentifier.ES256)),
                300000L,
                List.of(),
                new AuthenticatorSelectionCriteria(
                    null, ResidentKeyRequirement.REQUIRED, UserVerificationRequirement.REQUIRED),
                AttestationConveyancePreference.NONE,
                null));
    Map<String, Object> response = new LinkedHashMap<>();
    response.put(
        "clientDataJSON", B64.encodeToString(credential.getResponse().getClientDataJSON()));
    response.put(
        "attestationObject", B64.encodeToString(credential.getResponse().getAttestationObject()));
    response.put("transports", List.of("internal"));
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("id", B64.encodeToString(credential.getRawId()));
    result.put("rawId", B64.encodeToString(credential.getRawId()));
    result.put("type", "public-key");
    result.put("response", response);
    result.put("clientExtensionResults", Map.of());
    result.put("authenticatorAttachment", "platform");
    return json.writeValueAsString(result);
  }

  private ResultActions register(String ceremonyId, String code, String credential)
      throws Exception {
    return mvc.perform(
        write(
            "/api/v1/auth/passkeys",
            "{\"ceremony_id\":\"%s\",\"activation_code\":\"%s\",\"credential\":%s,\"device_label\":\"내 노트북\"}"
                .formatted(ceremonyId, code, credential)));
  }

  private JsonNode loginOptions() throws Exception {
    return body(
        mvc.perform(write("/api/v1/auth/sessions/options", "{}")).andExpect(status().isOk()));
  }

  /** 기기가 패스키로 서명한다 — 서버가 준 선택지로 */
  private String asserted(ClientPlatform device, JsonNode publicKey) {
    var credential =
        device.get(
            new PublicKeyCredentialRequestOptions(
                new DefaultChallenge(B64D.decode(publicKey.path("challenge").asString())),
                300000L,
                publicKey.path("rpId").asString(),
                null,
                UserVerificationRequirement.REQUIRED,
                null));
    Map<String, Object> response = new LinkedHashMap<>();
    response.put(
        "clientDataJSON", B64.encodeToString(credential.getResponse().getClientDataJSON()));
    response.put(
        "authenticatorData", B64.encodeToString(credential.getResponse().getAuthenticatorData()));
    response.put("signature", B64.encodeToString(credential.getResponse().getSignature()));
    if (credential.getResponse().getUserHandle() != null) {
      response.put("userHandle", B64.encodeToString(credential.getResponse().getUserHandle()));
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("id", B64.encodeToString(credential.getRawId()));
    result.put("rawId", B64.encodeToString(credential.getRawId()));
    result.put("type", "public-key");
    result.put("response", response);
    result.put("clientExtensionResults", Map.of());
    return json.writeValueAsString(result);
  }

  private ResultActions login(String ceremonyId, String credential) throws Exception {
    return mvc.perform(
        write(
            "/api/v1/auth/sessions",
            "{\"ceremony_id\":\"%s\",\"credential\":%s}".formatted(ceremonyId, credential)));
  }

  /** 가입하고 패스키를 등록한 기기 */
  private ClientPlatform registeredDevice(String email) throws Exception {
    JsonNode signedUp = signup(email);
    String code = signedUp.path("registration_code").asString();
    ClientPlatform device = device();
    JsonNode options = registrationOptions(code);
    register(
            options.path("ceremony_id").asString(),
            code,
            created(device, options.path("public_key")))
        .andExpect(status().isCreated());
    return device;
  }

  private Cookie loggedIn(ClientPlatform device) throws Exception {
    JsonNode options = loginOptions();
    MockHttpServletResponse response =
        login(options.path("ceremony_id").asString(), asserted(device, options.path("public_key")))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse();
    Cookie cookie = response.getCookie(sessionProperties.cookieName());
    assertThat(cookie).isNotNull();
    return cookie;
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  @Test
  void 가입하고_패스키를_등록하고_로그인해_내_계정을_읽고_로그아웃한다() throws Exception {
    JsonNode signedUp = signup("owner@example.test");
    String code = signedUp.path("registration_code").asString();
    String account = signedUp.path("account_id").asString();
    ClientPlatform device = device();

    JsonNode options = registrationOptions(code);
    JsonNode publicKey = options.path("public_key");
    assertThat(publicKey.path("rp").path("id").asString()).isEqualTo(auth.rpId());
    assertThat(publicKey.path("user").path("name").asString()).isEqualTo("owner@example.test");
    assertThat(publicKey.path("authenticatorSelection").path("residentKey").asString())
        .isEqualTo("required");
    assertThat(publicKey.path("authenticatorSelection").path("userVerification").asString())
        .isEqualTo("required");
    // 로그인 전 — 세션 쿠키는 아직 없다
    register(options.path("ceremony_id").asString(), code, created(device, publicKey))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.authenticator_id").isString())
        .andExpect(jsonPath("$.account_id").value(account));

    assertThat(
            count(
                "select count(*) from mlaa.authenticator where removed_at is null and label = '내 노트북'"
                    + " and attestation_object is not null and sign_count >= 0"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.activation_code where used_at is not null and used_am_id is not null"))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.organization where signup_done_at is not null"))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.login_session")).isZero();

    JsonNode loginOptions = loginOptions();
    assertThat(loginOptions.path("public_key").path("userVerification").asString())
        .isEqualTo("required");
    MockHttpServletResponse loggedIn =
        login(
                loginOptions.path("ceremony_id").asString(),
                asserted(device, loginOptions.path("public_key")))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.account_id").value(account))
            .andExpect(jsonPath("$.account_kind").value("소유자"))
            .andExpect(
                jsonPath("$.organization_id").value(signedUp.path("organization_id").asString()))
            .andExpect(jsonPath("$.expires_at").isString())
            .andReturn()
            .getResponse();
    Cookie session = loggedIn.getCookie(sessionProperties.cookieName());
    assertThat(session).isNotNull();
    assertThat(session.isHttpOnly()).isTrue();
    assertThat(session.getPath()).isEqualTo("/");
    // 세션 값의 원문은 표에 없다
    assertThat(
            count(
                "select count(*) from mlaa.login_session where encode(token, 'escape') like '%"
                    + session.getValue().substring(0, 8)
                    + "%'"))
        .isZero();
    assertThat(count("select count(*) from mlaa.audit_log where action_id = 'P-PREAUTH-LOGIN'"))
        .isEqualTo(1);

    mvc.perform(get("/api/v1/me").cookie(session))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(account))
        .andExpect(jsonPath("$.kind").value("소유자"))
        .andExpect(jsonPath("$.member_name").value("민기"))
        .andExpect(jsonPath("$.email").value("owner@example.test"))
        .andExpect(jsonPath("$.org_name").value("시연 조직"))
        .andExpect(jsonPath("$.role_id").value(Seeds.OWNER_ROLE.toString()))
        .andExpect(jsonPath("$.scope_kind").value("조직"));
    mvc.perform(get("/api/v1/me/permissions").cookie(session))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.scope_kind").value("조직"))
        .andExpect(jsonPath("$.authz_version").value(1))
        .andExpect(jsonPath("$.actions").isArray());

    mvc.perform(
            delete("/api/v1/auth/sessions/current")
                .with(csrf())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .cookie(session))
        .andExpect(status().isNoContent());
    mvc.perform(get("/api/v1/me").cookie(session)).andExpect(status().isUnauthorized());
    assertThat(count("select count(*) from mlaa.login_session where revoked_at is not null"))
        .isEqualTo(1);
  }

  @Test
  void 내_유효_권한은_역할이_허용한_행위를_준다() throws Exception {
    ClientPlatform device = registeredDevice("perm@example.test");
    Seeds.run(
        postgres,
        """
        insert into mlaa.action (id, agent_ok, mcp_ok, class, name, action_group)
        values ('P-ORG-MEMBER', false, false, '주인', '구성원 관리', '조직');
        insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
        values ('%s', 1, 'P-ORG-MEMBER', null, '조직', '주인', '주인');
        """
            .formatted(Seeds.OWNER_ROLE));
    Cookie session = loggedIn(device);

    mvc.perform(get("/api/v1/me/permissions").cookie(session))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.actions[?(@ == 'P-ORG-MEMBER')]").isNotEmpty())
        .andExpect(jsonPath("$.actions[?(@ == 'P-MEMBER-WRITE')]").isNotEmpty())
        .andExpect(jsonPath("$.actions[?(@ == 'P-NOT-AN-ACTION')]").isEmpty());
    mvc.perform(
            get("/api/v1/me/permissions")
                .param("project_id", UUID.randomUUID().toString())
                .cookie(session))
        .andExpect(status().isNotFound());
  }

  @Test
  void 등록_코드는_한_번만_쓰인다() throws Exception {
    JsonNode signedUp = signup("once@example.test");
    String code = signedUp.path("registration_code").asString();
    ClientPlatform device = device();
    JsonNode options = registrationOptions(code);
    register(
            options.path("ceremony_id").asString(),
            code,
            created(device, options.path("public_key")))
        .andExpect(status().isCreated());

    mvc.perform(write("/api/v1/auth/passkeys/options", "{\"activation_code\":\"" + code + "\"}"))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(write("/api/v1/auth/passkeys/options", "{\"activation_code\":\"no-such-code\"}"))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.authenticator")).isEqualTo(1);
  }

  @Test
  void 등록_의식은_한_번만_끝낼_수_있고_다른_코드로는_끝내지_못한다() throws Exception {
    JsonNode signedUp = signup("ceremony@example.test");
    String code = signedUp.path("registration_code").asString();
    ClientPlatform device = device();
    JsonNode options = registrationOptions(code);
    String credential = created(device, options.path("public_key"));

    register(options.path("ceremony_id").asString(), "another-code", credential)
        .andExpect(status().isUnprocessableContent());
    // 의식은 꺼내면서 없어졌다 — 맞는 코드로 다시 내도 통하지 않는다
    register(options.path("ceremony_id").asString(), code, credential)
        .andExpect(status().isUnprocessableContent());
    register("no-such-ceremony", code, credential).andExpect(status().isUnprocessableContent());

    assertThat(count("select count(*) from mlaa.authenticator")).isZero();
    assertThat(count("select count(*) from mlaa.activation_code where used_at is not null"))
        .isZero();
  }

  @Test
  void 같은_로그인_자료를_다시_내면_통하지_않는다() throws Exception {
    ClientPlatform device = registeredDevice("replay@example.test");
    JsonNode options = loginOptions();
    String credential = asserted(device, options.path("public_key"));
    login(options.path("ceremony_id").asString(), credential).andExpect(status().isCreated());

    login(options.path("ceremony_id").asString(), credential)
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/unauthenticated"));

    assertThat(count("select count(*) from mlaa.login_session")).isEqualTo(1);
    assertThat(count("select count(*) from mlaa.outside_event where kind = '로그인 실패(계정 모름)'"))
        .isEqualTo(1);
  }

  @Test
  void 다른_의식의_도전값으로_만든_자료와_등록하지_않은_기기는_같은_401() throws Exception {
    ClientPlatform device = registeredDevice("wrong@example.test");
    JsonNode first = loginOptions();
    JsonNode second = loginOptions();

    // 첫 의식의 도전값에 서명한 자료를 둘째 의식 번호로 낸다
    login(second.path("ceremony_id").asString(), asserted(device, first.path("public_key")))
        .andExpect(status().isUnauthorized());

    JsonNode third = loginOptions();
    ClientPlatform stranger = device();
    JsonNode strangerOptions = registrationOptionsFor(stranger);
    assertThat(strangerOptions).isNotNull();
    login(third.path("ceremony_id").asString(), asserted(stranger, third.path("public_key")))
        .andExpect(status().isUnauthorized());

    assertThat(count("select count(*) from mlaa.login_session")).isZero();
  }

  /** 낯선 기기에 이 서비스의 패스키를 하나 만들어 둔다(서버에는 등록하지 않는다) */
  private JsonNode registrationOptionsFor(ClientPlatform stranger) throws Exception {
    JsonNode signedUp = signup("stranger@example.test");
    JsonNode options = registrationOptions(signedUp.path("registration_code").asString());
    created(stranger, options.path("public_key"));
    return options;
  }

  @Test
  void 세션_쿠키가_없거나_엉뚱하면_401() throws Exception {
    mvc.perform(get("/api/v1/me")).andExpect(status().isUnauthorized());
    mvc.perform(
            get("/api/v1/me").cookie(new Cookie(sessionProperties.cookieName(), "not-a-session")))
        .andExpect(status().isUnauthorized());
    mvc.perform(
            delete("/api/v1/auth/sessions/current")
                .with(csrf())
                .header("Idempotency-Key", UUID.randomUUID().toString()))
        .andExpect(status().isUnauthorized());
  }
}
