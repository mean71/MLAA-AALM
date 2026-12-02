package dev.mlaa.global.testing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import jakarta.servlet.http.Cookie;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 시험이 사람처럼 가입하고 패스키를 등록하고 로그인하는 길 — 소프트웨어 인증 기기가 진짜 서명을 만든다.
 *
 * <p>화면이 하는 그대로 한다: 서버가 준 선택지(JSON)를 기기에 넘기고, 기기가 만든 결과를 JSON으로 되돌린다.
 */
public final class PasskeyFlows {

  private static final Pattern DIGITS = Pattern.compile("[0-9]{6}");
  private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
  private static final Base64.Decoder B64D = Base64.getUrlDecoder();

  /** 가입의 필수 동의 — 이용약관은 그 버전에 */
  private static String consents(int termsVersion) {
    return """
    [{"item":"이용약관 동의","legal_version":%d,"choice":"동의"},
     {"item":"개인정보 처리방침 고지 확인","choice":"동의"}]
    """
        .formatted(termsVersion);
  }

  private final MockMvc mvc;
  private final CapturingMail.Outbox outbox;
  private final String origin;
  private final String cookieName;
  private final JsonMapper json = JsonMapper.builder().build();
  private @Nullable ClientPlatform lastDevice;
  private final Map<String, ClientPlatform> sessionDevices = new java.util.HashMap<>();

  public PasskeyFlows(MockMvc mvc, CapturingMail.Outbox outbox, String origin, String cookieName) {
    this.mvc = mvc;
    this.outbox = outbox;
    this.origin = origin;
    this.cookieName = cookieName;
  }

  /** 사람의 기기 하나 */
  public ClientPlatform device() {
    return new ClientPlatform(
        new Origin(origin), new WebAuthnAuthenticatorAdaptor(new PackedAuthenticator()));
  }

  /** 로그인 전 쓰기 */
  public MockHttpServletRequestBuilder write(String path, String body) {
    return write(path, body, null);
  }

  /** 쓰기 — 세션 쿠키가 있으면 싣는다 */
  public MockHttpServletRequestBuilder write(String path, String body, @Nullable Cookie session) {
    MockHttpServletRequestBuilder request =
        post(path)
            .with(csrf())
            .header("Idempotency-Key", UUID.randomUUID().toString())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body);
    return session == null ? request : request.cookie(session);
  }

  /** 고치기(PUT) — 세션 쿠키와 함께 */
  public MockHttpServletRequestBuilder put(String path, String body, Cookie session) {
    return org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(path)
        .with(csrf())
        .header("Idempotency-Key", UUID.randomUUID().toString())
        .contentType(MediaType.APPLICATION_JSON)
        .content(body)
        .cookie(session);
  }

  public JsonNode body(ResultActions result) throws Exception {
    return json.readTree(result.andReturn().getResponse().getContentAsString());
  }

  /** 방금 온 메일의 인증번호 */
  private String mailedCode() {
    assertThat(outbox.messages()).isNotEmpty();
    Matcher matcher = DIGITS.matcher(outbox.messages().get(outbox.messages().size() - 1).body());
    assertThat(matcher.find()).isTrue();
    return matcher.group();
  }

  /** 가입 — 응답(조직 · 계정 · 등록 코드 등)을 돌려준다 */
  public JsonNode signup(String email, String organizationName) throws Exception {
    return signup(email, organizationName, 1);
  }

  /** 가입 — 이용약관 동의는 그 버전에(지금 시행 중인 버전이어야 한다) */
  public JsonNode signup(String email, String organizationName, int termsVersion) throws Exception {
    outbox.clear();
    JsonNode sent =
        body(
            mvc.perform(
                    write(
                        "/api/v1/auth/email-codes",
                        "{\"purpose\":\"가입\",\"email\":\"" + email + "\"}"))
                .andExpect(status().isAccepted()));
    String flow = sent.path("flow_token").asString();
    JsonNode verified =
        body(
            mvc.perform(
                    write(
                        "/api/v1/auth/email-codes/verify",
                        "{\"flow_token\":\"" + flow + "\",\"code\":\"" + mailedCode() + "\"}"))
                .andExpect(status().isOk()));
    return body(
        mvc.perform(
                write(
                    "/api/v1/auth/signup",
                    """
                    {"email":"%s","organization_name":"%s","display_name":"소유자","flow_token":"%s",
                     "email_code_id":"%s","age_confirmed":true,"consents":%s}
                    """
                        .formatted(
                            email,
                            organizationName,
                            flow,
                            verified.path("email_code_ids").get(0).asString(),
                            consents(termsVersion))))
            .andExpect(status().isCreated()));
  }

  /** 첫 접속의 이메일 인증 — 활성화 코드로 번호를 받아 맞힌다 */
  public void verifyEmailForActivation(String activationCode) throws Exception {
    outbox.clear();
    JsonNode sent =
        body(
            mvc.perform(
                    write(
                        "/api/v1/auth/email-codes",
                        "{\"purpose\":\"활성화\",\"activation_code\":\"" + activationCode + "\"}"))
                .andExpect(status().isAccepted()));
    mvc.perform(
            write(
                "/api/v1/auth/email-codes/verify",
                "{\"flow_token\":\"%s\",\"code\":\"%s\",\"activation_code\":\"%s\"}"
                    .formatted(sent.path("flow_token").asString(), mailedCode(), activationCode)))
        .andExpect(status().isOk());
  }

  /** 등록 코드로 새 기기에 패스키를 등록한다 */
  public ClientPlatform registerPasskey(String code) throws Exception {
    ClientPlatform device = device();
    JsonNode options =
        body(
            mvc.perform(
                    write(
                        "/api/v1/auth/passkeys/options", "{\"activation_code\":\"" + code + "\"}"))
                .andExpect(status().isOk()));
    mvc.perform(
            write(
                "/api/v1/auth/passkeys",
                "{\"ceremony_id\":\"%s\",\"activation_code\":\"%s\",\"credential\":%s}"
                    .formatted(
                        options.path("ceremony_id").asString(),
                        code,
                        created(device, options.path("public_key")))))
        .andExpect(status().isCreated());
    lastDevice = device;
    return device;
  }

  /** 그 기기로 로그인해 세션 쿠키를 받는다 */
  public Cookie login(ClientPlatform device) throws Exception {
    JsonNode options =
        body(mvc.perform(write("/api/v1/auth/sessions/options", "{}")).andExpect(status().isOk()));
    Cookie cookie =
        mvc.perform(
                write(
                    "/api/v1/auth/sessions",
                    "{\"ceremony_id\":\"%s\",\"credential\":%s}"
                        .formatted(
                            options.path("ceremony_id").asString(),
                            asserted(device, options.path("public_key")))))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getCookie(cookieName);
    assertThat(cookie).isNotNull();
    sessionDevices.put(cookie.getValue(), device);
    return cookie;
  }

  /** 가입 → 패스키 등록 → 로그인까지 한 번에 — 소유자 계정의 세션 */
  public Cookie ownerSession(String email, String organizationName) throws Exception {
    JsonNode signedUp = signup(email, organizationName);
    return login(registerPasskey(signedUp.path("registration_code").asString()));
  }

  /**
   * 소유자가 구성원을 등록하고 그 역할의 업무 계정을 발급 · 연결한 뒤, 그 사람이 첫 접속을 마치고 로그인한 세션.
   *
   * @param roleId 조직 범위로 붙일 역할
   */
  public Cookie workSession(Cookie owner, String email, UUID roleId) throws Exception {
    return workSession(owner, email, "[{\"role_id\":\"" + roleId + "\",\"scope_kind\":\"조직\"}]");
  }

  /**
   * 발급하는 계정(소유자 · 조직 관리자)이 구성원을 등록하고 주어진 역할들을 붙여 업무 계정을 발급 · 연결한 뒤, 그 사람이 첫 접속을 마치고 로그인한 세션.
   *
   * @param roleGrants 발급 요청의 role_grants 배열(JSON)
   */
  public Cookie workSession(Cookie issuer, String email, String roleGrants) throws Exception {
    String member =
        body(mvc.perform(
                    write(
                        "/api/v1/org/members",
                        "{\"name\":\""
                            + email.substring(0, email.indexOf('@'))
                            + "\",\"email\":\""
                            + email
                            + "\"}",
                        issuer))
                .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String account =
        body(mvc.perform(
                    write("/api/v1/org/accounts", "{\"role_grants\":" + roleGrants + "}", issuer))
                .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String code =
        body(mvc.perform(
                    write(
                        "/api/v1/org/accounts/" + account + "/link",
                        "{\"member_id\":\"" + member + "\"}",
                        issuer))
                .andExpect(status().isCreated()))
            .path("activation_code")
            .asString();
    verifyEmailForActivation(code);
    return login(registerPasskey(code));
  }

  /** 그 기기가 서버의 등록 선택지로 새 패스키를 만든 결과(JSON) — 로그인한 사람의 패스키 더하기에 쓴다 */
  public String attestation(ClientPlatform device, JsonNode publicKey) {
    return created(device, publicKey);
  }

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
    return json.writeValueAsString(result);
  }

  /** 기능 영역(요구사항 문서) 하나를 만들고 그 ID를 돌려준다 — 요구는 기능 영역을 가리켜야 한다 */
  public String functionArea(Cookie session, String project) throws Exception {
    return body(mvc.perform(
                write(
                    "/api/v1/projects/" + project + "/records",
                    "{\"kind\":\"요구사항 문서\",\"title\":\"로그인\","
                        + "\"field_values\":{\"rg.status\":\"후보\"}}",
                    session))
            .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  /** 관리 승인에 묶일 입력은 키 순서의 JSON을 SHA-256으로 계산한다. */
  public String managementApproval(
      Cookie session,
      String kind,
      @Nullable String target,
      @Nullable String project,
      Map<String, Object> inputs)
      throws Exception {
    return managementApproval(session, kind, target, project, inputs, null, null);
  }

  /** 역할 할당 승인 — 열 때와 승인할 때 역할(role_id)을 싣는다(승인 기록의 행위를 역할 종류로 정함) */
  public String managementApproval(
      Cookie session,
      String kind,
      @Nullable String target,
      @Nullable String project,
      Map<String, Object> inputs,
      @Nullable String openRole,
      @Nullable String approveRole)
      throws Exception {
    byte[] digest =
        java.security.MessageDigest.getInstance("SHA-256")
            .digest(
                json.writeValueAsString(new java.util.TreeMap<>(inputs))
                    .getBytes(java.nio.charset.StandardCharsets.UTF_8));
    String request =
        "{\"target_kind\":\"%s\",\"target_version\":1,\"request_digest\":\"%s\"%s%s%s}"
            .formatted(
                kind,
                java.util.HexFormat.of().formatHex(digest),
                target == null ? "" : ",\"target_id\":\"" + target + "\"",
                project == null ? "" : ",\"project_id\":\"" + project + "\"",
                openRole == null ? "" : ",\"role_id\":\"" + openRole + "\"");
    JsonNode challenge =
        body(
            mvc.perform(write("/api/v1/approval-challenges", request, session))
                .andExpect(status().isCreated()));
    return body(mvc.perform(
                write(
                    "/api/v1/approvals",
                    "{\"challenge_id\":\"%s\",\"credential\":%s%s}"
                        .formatted(
                            challenge.path("id").asString(),
                            assertion(
                                java.util.Objects.requireNonNull(
                                    sessionDevices.get(session.getValue())),
                                challenge.path("public_key")),
                            approveRole == null ? "" : ",\"role_id\":\"" + approveRole + "\""),
                    session))
            .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  public String grantWithApproval(String body, Cookie session) throws Exception {
    Map<String, Object> inputs =
        json.readValue(body, new tools.jackson.core.type.TypeReference<>() {});
    inputs.remove("approval_id");
    inputs.putIfAbsent("scope_prj_id", null);
    String role = (String) inputs.get("role_id");
    String approval =
        managementApproval(
            session, "역할 할당", null, (String) inputs.get("scope_prj_id"), inputs, role, role);
    inputs.put("approval_id", approval);
    return json.writeValueAsString(inputs);
  }

  /**
   * 승인자 역할(승인 전용 — 공유 기준 변경 승인 · 거절)을 그 프로젝트 범위로 붙인다. 시험 준비용으로 관리자 계정이 할당 줄을 바로 넣고 조직의 권한 버전을 올린다.
   *
   * <p>제품 기본 역할에서 승인은 승인자 역할에만 있다 — 프로젝트를 만든 사람이나 조직 관리자에게 저절로 딸려 오지 않는다. 승인 전용 역할을 이미 있는 계정에 주는
   * 연산은 아직 승인 입력을 받지 않아(거부됨) 그 연산 대신 줄을 넣는다.
   */
  public void grantApprover(
      org.testcontainers.postgresql.PostgreSQLContainer postgres, Cookie subject, String project)
      throws Exception {
    String subjectId =
        body(mvc.perform(
                    org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(
                            "/api/v1/me")
                        .cookie(subject))
                .andExpect(status().isOk()))
            .path("id")
            .asString();
    Seeds.run(
        postgres,
        """
        insert into mlaa.role_grant (id, subject_id, role_id, role_ver, scope_kind, scope_prj_id, org_id,
          basis_kind, at, same_person, role_class, subject_kind)
        select gen_random_uuid(), a.id, '%1$s', 1, '프로젝트', '%2$s', a.org_id,
          '명시 할당', now(), false, '승인 전용', '작업' from mlaa.account a where a.id = '%3$s';
        update mlaa.organization set auth_ver = auth_ver + 1
        where id = (select org_id from mlaa.account where id = '%3$s');
        """
            .formatted(Seeds.APPROVER_ROLE, project, subjectId));
  }

  /** 역할 하나를 그 프로젝트 범위로 준다 — 주는 계정이 패스키를 다시 확인한다 */
  public void grantProjectRole(Cookie granter, Cookie subject, UUID role, String project)
      throws Exception {
    String subjectId =
        body(mvc.perform(
                    org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(
                            "/api/v1/me")
                        .cookie(subject))
                .andExpect(status().isOk()))
            .path("id")
            .asString();
    mvc.perform(
            write(
                "/api/v1/org/role-grants",
                grantWithApproval(
                    "{\"subject_id\":\"%s\",\"role_id\":\"%s\",\"role_ver\":1,\"scope_kind\":\"프로젝트\",\"scope_prj_id\":\"%s\"}"
                        .formatted(subjectId, role, project),
                    granter),
                granter))
        .andExpect(status().isCreated());
  }

  public String revokeWithApproval(String target, @Nullable String project, Cookie session)
      throws Exception {
    return "{\"approval_id\":\""
        + managementApproval(session, "역할 할당 회수", target, project, Map.of())
        + "\"}";
  }

  /** 방금 패스키를 등록한 기기 */
  public ClientPlatform lastDevice() {
    if (lastDevice == null) {
      throw new IllegalStateException("아직 등록한 기기가 없다");
    }
    return lastDevice;
  }

  /** 그 기기가 서버의 선택지(도전값)에 패스키로 서명한 결과(JSON) — 로그인과 재확인에 쓴다 */
  public String assertion(ClientPlatform device, JsonNode publicKey) {
    return asserted(device, publicKey);
  }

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
}
