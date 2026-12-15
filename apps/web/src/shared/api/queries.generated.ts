// 자동 생성 — design/front.json · 현재 API 계약 → scripts/gen-front.mjs. 손으로 고치지 않음.
import { useQuery } from '@tanstack/react-query';
import {
  getPublicSignupGateOptions,
  getPublicSignupGateQueryKey,
  getPublicLegalDocumentsOptions,
  getPublicLegalDocumentsQueryKey,
  getMeAccountsOptions,
  getMeAccountsQueryKey,
  getMeOptions,
  getMeQueryKey,
  getMeSecurityOptions,
  getMeSecurityQueryKey,
  getMePasskeysOptions,
  getMePasskeysQueryKey,
  getMeDataOptions,
  getMeDataQueryKey,
  getOrgAccountsOptions,
  getOrgAccountsQueryKey,
  getOrgAccountsAccountIdOptions,
  getOrgAccountsAccountIdQueryKey,
  getOrgAccountsAccountIdActivationCodesOptions,
  getOrgAccountsAccountIdActivationCodesQueryKey,
  getOrgTeamsOptions,
  getOrgTeamsQueryKey,
  getOrgPolicyOptions,
  getOrgPolicyQueryKey,
  getProjectsOptions,
  getProjectsQueryKey,
  getProjectsProjectIdMembersOptions,
  getProjectsProjectIdMembersQueryKey,
  getOrgRolesOptions,
  getOrgRolesQueryKey,
  getOrgRoleGrantsOptions,
  getOrgRoleGrantsQueryKey,
  getAuditLogsOptions,
  getAuditLogsQueryKey,
  getProjectsProjectIdRecordsOptions,
  getProjectsProjectIdRecordsQueryKey,
  getRecordsRecordIdOptions,
  getRecordsRecordIdQueryKey,
  getRecordsRecordIdVersionsOptions,
  getRecordsRecordIdVersionsQueryKey,
  getRecordsRecordIdVersionsCompareOptions,
  getRecordsRecordIdVersionsCompareQueryKey,
  getApprovalsOptions,
  getApprovalsQueryKey,
  getProjectsProjectIdChangeRequestsOptions,
  getProjectsProjectIdChangeRequestsQueryKey,
  getChangeRequestsChangeRequestIdOptions,
  getChangeRequestsChangeRequestIdQueryKey,
  getProjectsProjectIdRecheckTargetsOptions,
  getProjectsProjectIdRecheckTargetsQueryKey,
  getRecordsRecordIdTraceLinksOptions,
  getRecordsRecordIdTraceLinksQueryKey,
  getRecordsRecordIdStaleLinksOptions,
  getRecordsRecordIdStaleLinksQueryKey,
  getRecordsRecordIdReferrersOptions,
  getRecordsRecordIdReferrersQueryKey,
  getProjectsProjectIdTraceMatrixOptions,
  getProjectsProjectIdTraceMatrixQueryKey,
  getProjectsProjectIdBaselinesOptions,
  getProjectsProjectIdBaselinesQueryKey,
  getProjectsProjectIdBaselinesPreviewOptions,
  getProjectsProjectIdBaselinesPreviewQueryKey,
  getBaselinesBaselineIdOptions,
  getBaselinesBaselineIdQueryKey,
  getProjectsProjectIdDocumentsFormOptions,
  getProjectsProjectIdDocumentsFormQueryKey,
  getProjectsProjectIdDocumentsFormExportOptions,
  getProjectsProjectIdDocumentsFormExportQueryKey,
  getProjectsProjectIdRequirementAreasOptions,
  getProjectsProjectIdRequirementAreasQueryKey,
  getProjectsProjectIdRequirementsOptions,
  getProjectsProjectIdRequirementsQueryKey,
  getProjectsProjectIdCharterOptions,
  getProjectsProjectIdCharterQueryKey,
  getProjectsProjectIdGoalsOptions,
  getProjectsProjectIdGoalsQueryKey,
  getRecordsRecordIdMeasurementsOptions,
  getRecordsRecordIdMeasurementsQueryKey,
  getProjectsProjectIdStakeholdersOptions,
  getProjectsProjectIdStakeholdersQueryKey,
  getProjectsProjectIdPersonasOptions,
  getProjectsProjectIdPersonasQueryKey,
  getProjectsProjectIdOriginalRequirementsOptions,
  getProjectsProjectIdOriginalRequirementsQueryKey,
  getProjectsProjectIdBusinessFlowsOptions,
  getProjectsProjectIdBusinessFlowsQueryKey,
  getProjectsProjectIdIssuesImprovementsOptions,
  getProjectsProjectIdIssuesImprovementsQueryKey,
  getProjectsProjectIdUseCasesOptions,
  getProjectsProjectIdUseCasesQueryKey,
  getProjectsProjectIdDataDesignTablesOptions,
  getProjectsProjectIdDataDesignTablesQueryKey,
  getRecordsRecordIdTableDetailOptions,
  getRecordsRecordIdTableDetailQueryKey,
  getRecordsRecordIdDrawingModelOptions,
  getRecordsRecordIdDrawingModelQueryKey,
  getProjectsProjectIdDataDesignErdOptions,
  getProjectsProjectIdDataDesignErdQueryKey,
  getRecordsRecordIdCapacityResultOptions,
  getRecordsRecordIdCapacityResultQueryKey,
  getRecordsRecordIdMigrationGapsOptions,
  getRecordsRecordIdMigrationGapsQueryKey,
  getProjectsProjectIdDataDesignModelingPoliciesOptions,
  getProjectsProjectIdDataDesignModelingPoliciesQueryKey,
  getProjectsProjectIdDataDesignIntegrityRulesOptions,
  getProjectsProjectIdDataDesignIntegrityRulesQueryKey,
  getRecordsRecordIdAssignmentOptions,
  getRecordsRecordIdAssignmentQueryKey,
  getRecordsRecordIdApprovalRequestsOptions,
  getRecordsRecordIdApprovalRequestsQueryKey,
  getProjectsProjectIdApprovalRequestsOptions,
  getProjectsProjectIdApprovalRequestsQueryKey,
  getChangeRequestsChangeRequestIdImpactPreviewOptions,
  getChangeRequestsChangeRequestIdImpactPreviewQueryKey,
  getOpsServiceControlsOptions,
  getOpsServiceControlsQueryKey,
  getOpsInvitationsOptions,
  getOpsInvitationsQueryKey,
  getOpsReportsOptions,
  getOpsReportsQueryKey,
  getProjectsProjectIdDecisionsOptions,
  getProjectsProjectIdDecisionsQueryKey,
  getProjectsProjectIdJudgmentItemsOptions,
  getProjectsProjectIdJudgmentItemsQueryKey,
  getProjectsProjectIdJudgmentFormOptions,
  getProjectsProjectIdJudgmentFormQueryKey,
  getProjectsProjectIdWorkItemsOptions,
  getProjectsProjectIdWorkItemsQueryKey,
  getRecordsRecordIdDependenciesOptions,
  getRecordsRecordIdDependenciesQueryKey,
  getProjectsProjectIdNextWorkOptions,
  getProjectsProjectIdNextWorkQueryKey,
  getRecordsRecordIdWorkStatusOptions,
  getRecordsRecordIdWorkStatusQueryKey,
  getProjectsProjectIdDashboardOptions,
  getProjectsProjectIdDashboardQueryKey,
  getMePendingOptions,
  getMePendingQueryKey,
  getMeHomeSummaryOptions,
  getMeHomeSummaryQueryKey,
  getMeWorkOptions,
  getMeWorkQueryKey,
  getProjectsProjectIdRisksOptions,
  getProjectsProjectIdRisksQueryKey,
  getProjectsProjectIdTechDebtsOptions,
  getProjectsProjectIdTechDebtsQueryKey,
  getProjectsProjectIdArchitectureViewsViewOptions,
  getProjectsProjectIdArchitectureViewsViewQueryKey,
  getProjectsProjectIdArchitectureDriversOptions,
  getProjectsProjectIdArchitectureDriversQueryKey,
  getProjectsProjectIdArchitectureStructureOptions,
  getProjectsProjectIdArchitectureStructureQueryKey,
  getProjectsProjectIdArchitectureStackOptions,
  getProjectsProjectIdArchitectureStackQueryKey,
  getProjectsProjectIdScreensOptions,
  getProjectsProjectIdScreensQueryKey,
  getProjectsProjectIdDetailedDesignSummaryOptions,
  getProjectsProjectIdDetailedDesignSummaryQueryKey,
  getProjectsProjectIdDetailedDesignModulesModuleIdOptions,
  getProjectsProjectIdDetailedDesignModulesModuleIdQueryKey,
  getProjectsProjectIdAuthzDesignsMatrixOptions,
  getProjectsProjectIdAuthzDesignsMatrixQueryKey,
  getProjectsProjectIdInterfacesSummaryOptions,
  getProjectsProjectIdInterfacesSummaryQueryKey,
  getProjectsProjectIdInterfacesOptions,
  getProjectsProjectIdInterfacesQueryKey,
  getProjectsProjectIdInterfacesQueriesOptions,
  getProjectsProjectIdInterfacesQueriesQueryKey,
  getProjectsProjectIdInterfacesErrorCodesOptions,
  getProjectsProjectIdInterfacesErrorCodesQueryKey,
  getRecordsRecordIdInterfaceOptions,
  getRecordsRecordIdInterfaceQueryKey,
  getRecordsRecordIdInterfaceLinksOptions,
  getRecordsRecordIdInterfaceLinksQueryKey,
  getProjectsProjectIdAgentConnectionsOptions,
  getProjectsProjectIdAgentConnectionsQueryKey,
} from './generated/@tanstack/react-query.gen';
import {
  getPublicSignupGate,
  getPublicLegalDocuments,
  postPublicInvitationsCheck,
  postAuthActivationCheck,
  getMeAccounts,
  getMe,
  getMeSecurity,
  getMePasskeys,
  getMeData,
  getOrgAccounts,
  getOrgAccountsAccountId,
  getOrgAccountsAccountIdActivationCodes,
  getOrgTeams,
  getOrgPolicy,
  getProjects,
  getProjectsProjectIdMembers,
  getOrgRoles,
  postOrgRolesImpactPreview,
  getOrgRoleGrants,
  getAuditLogs,
  getProjectsProjectIdRecords,
  getRecordsRecordId,
  getRecordsRecordIdVersions,
  getRecordsRecordIdVersionsCompare,
  getApprovals,
  getProjectsProjectIdChangeRequests,
  getChangeRequestsChangeRequestId,
  getProjectsProjectIdRecheckTargets,
  getRecordsRecordIdTraceLinks,
  getRecordsRecordIdStaleLinks,
  getRecordsRecordIdReferrers,
  getProjectsProjectIdTraceMatrix,
  getProjectsProjectIdBaselines,
  getProjectsProjectIdBaselinesPreview,
  getBaselinesBaselineId,
  getProjectsProjectIdDocumentsForm,
  getProjectsProjectIdDocumentsFormExport,
  getProjectsProjectIdRequirementAreas,
  getProjectsProjectIdRequirements,
  getProjectsProjectIdCharter,
  getProjectsProjectIdGoals,
  getRecordsRecordIdMeasurements,
  getProjectsProjectIdStakeholders,
  getProjectsProjectIdPersonas,
  getProjectsProjectIdOriginalRequirements,
  getProjectsProjectIdBusinessFlows,
  getProjectsProjectIdIssuesImprovements,
  getProjectsProjectIdUseCases,
  getProjectsProjectIdDataDesignTables,
  getRecordsRecordIdTableDetail,
  getRecordsRecordIdDrawingModel,
  getProjectsProjectIdDataDesignErd,
  getRecordsRecordIdCapacityResult,
  getRecordsRecordIdMigrationGaps,
  getProjectsProjectIdDataDesignModelingPolicies,
  getProjectsProjectIdDataDesignIntegrityRules,
  getRecordsRecordIdAssignment,
  getRecordsRecordIdApprovalRequests,
  getProjectsProjectIdApprovalRequests,
  getChangeRequestsChangeRequestIdImpactPreview,
  getOpsServiceControls,
  getOpsInvitations,
  getOpsReports,
  getProjectsProjectIdDecisions,
  getProjectsProjectIdJudgmentItems,
  getProjectsProjectIdJudgmentForm,
  getProjectsProjectIdWorkItems,
  getRecordsRecordIdDependencies,
  getProjectsProjectIdNextWork,
  getRecordsRecordIdWorkStatus,
  getProjectsProjectIdDashboard,
  getMePending,
  getMeHomeSummary,
  getMeWork,
  getProjectsProjectIdRisks,
  getProjectsProjectIdTechDebts,
  getProjectsProjectIdArchitectureViewsView,
  getProjectsProjectIdArchitectureDrivers,
  getProjectsProjectIdArchitectureStructure,
  getProjectsProjectIdArchitectureStack,
  getProjectsProjectIdScreens,
  getProjectsProjectIdDetailedDesignSummary,
  getProjectsProjectIdDetailedDesignModulesModuleId,
  getProjectsProjectIdAuthzDesignsMatrix,
  getProjectsProjectIdInterfacesSummary,
  getProjectsProjectIdInterfaces,
  getProjectsProjectIdInterfacesQueries,
  getProjectsProjectIdInterfacesErrorCodes,
  getRecordsRecordIdInterface,
  getRecordsRecordIdInterfaceLinks,
  getProjectsProjectIdAgentConnections,
} from './generated/sdk.gen';
export const READ_CALLS = {
  get 'Q-0040-09'() {
    return getPublicSignupGate;
  },
  get 'Q-0010-01'() {
    return getPublicLegalDocuments;
  },
  get 'Q-0040-02'() {
    return {
      post_public_invitations_check: postPublicInvitationsCheck,
      get_ops_invitations: getOpsInvitations,
    };
  },
  get 'Q-0019-06'() {
    return postAuthActivationCheck;
  },
  get 'Q-0019-07'() {
    return getMeAccounts;
  },
  get 'Q-0019-18'() {
    return getMe;
  },
  get 'Q-0019-12'() {
    return { get_me_security: getMeSecurity, get_me_passkeys: getMePasskeys };
  },
  get 'Q-0019-27'() {
    return getMeData;
  },
  get 'Q-0019-03'() {
    return getOrgAccounts;
  },
  get 'Q-0019-17'() {
    return getOrgAccountsAccountId;
  },
  get 'Q-0019-05'() {
    return getOrgAccountsAccountIdActivationCodes;
  },
  get 'Q-0019-16'() {
    return getOrgTeams;
  },
  get 'Q-0019-14'() {
    return getOrgPolicy;
  },
  get 'Q-0019-08'() {
    return getProjects;
  },
  get 'Q-0019-19'() {
    return getProjectsProjectIdMembers;
  },
  get 'Q-0019-13'() {
    return getOrgRoles;
  },
  get 'Q-0019-20'() {
    return postOrgRolesImpactPreview;
  },
  get 'Q-0019-04'() {
    return getOrgRoleGrants;
  },
  get 'Q-0019-09'() {
    return getAuditLogs;
  },
  get 'Q-0023-01'() {
    return {
      get_projects_project_id_records: getProjectsProjectIdRecords,
      get_projects_project_id_decisions: getProjectsProjectIdDecisions,
    };
  },
  get 'Q-0023-02'() {
    return {
      get_records_record_id: getRecordsRecordId,
      get_records_record_id_assignment: getRecordsRecordIdAssignment,
    };
  },
  get 'Q-0023-14'() {
    return getRecordsRecordIdVersions;
  },
  get 'Q-0023-04'() {
    return getRecordsRecordIdVersionsCompare;
  },
  get 'Q-0019-01'() {
    return {
      get_approvals: getApprovals,
      get_records_record_id_approval_requests: getRecordsRecordIdApprovalRequests,
      get_projects_project_id_approval_requests: getProjectsProjectIdApprovalRequests,
    };
  },
  get 'Q-0023-07'() {
    return getProjectsProjectIdChangeRequests;
  },
  get 'Q-0023-03'() {
    return getChangeRequestsChangeRequestId;
  },
  get 'Q-0047-02'() {
    return getProjectsProjectIdRecheckTargets;
  },
  get 'Q-0023-05'() {
    return getRecordsRecordIdTraceLinks;
  },
  get 'Q-0023-06'() {
    return getRecordsRecordIdStaleLinks;
  },
  get 'Q-0023-15'() {
    return getRecordsRecordIdReferrers;
  },
  get 'Q-0047-01'() {
    return getProjectsProjectIdTraceMatrix;
  },
  get 'Q-0023-11'() {
    return getProjectsProjectIdBaselines;
  },
  get 'Q-0023-13'() {
    return getProjectsProjectIdBaselinesPreview;
  },
  get 'Q-0023-12'() {
    return getBaselinesBaselineId;
  },
  get 'Q-0046-01'() {
    return getProjectsProjectIdDocumentsForm;
  },
  get 'Q-0046-02'() {
    return getProjectsProjectIdDocumentsFormExport;
  },
  get 'Q-0023-10'() {
    return getProjectsProjectIdRequirementAreas;
  },
  get 'Q-0023-08'() {
    return getProjectsProjectIdRequirements;
  },
  get 'Q-0051-01'() {
    return getProjectsProjectIdCharter;
  },
  get 'Q-0051-08'() {
    return {
      get_projects_project_id_goals: getProjectsProjectIdGoals,
      get_records_record_id_measurements: getRecordsRecordIdMeasurements,
    };
  },
  get 'Q-0051-02'() {
    return getProjectsProjectIdStakeholders;
  },
  get 'Q-0051-03'() {
    return getProjectsProjectIdPersonas;
  },
  get 'Q-0051-04'() {
    return getProjectsProjectIdOriginalRequirements;
  },
  get 'Q-0051-05'() {
    return getProjectsProjectIdBusinessFlows;
  },
  get 'Q-0051-06'() {
    return getProjectsProjectIdIssuesImprovements;
  },
  get 'Q-0051-07'() {
    return getProjectsProjectIdUseCases;
  },
  get 'Q-0048-05'() {
    return getProjectsProjectIdDataDesignTables;
  },
  get 'Q-0048-06'() {
    return getRecordsRecordIdTableDetail;
  },
  get 'Q-0048-22'() {
    return getRecordsRecordIdDrawingModel;
  },
  get 'Q-0048-07'() {
    return getProjectsProjectIdDataDesignErd;
  },
  get 'Q-0048-16'() {
    return getRecordsRecordIdCapacityResult;
  },
  get 'Q-0048-09'() {
    return getRecordsRecordIdMigrationGaps;
  },
  get 'Q-0048-20'() {
    return getProjectsProjectIdDataDesignModelingPolicies;
  },
  get 'Q-0048-21'() {
    return getProjectsProjectIdDataDesignIntegrityRules;
  },
  get 'Q-0017-01'() {
    return getChangeRequestsChangeRequestIdImpactPreview;
  },
  get 'Q-0040-04'() {
    return getOpsServiceControls;
  },
  get 'Q-0040-01'() {
    return getOpsReports;
  },
  get 'Q-0026-03'() {
    return getProjectsProjectIdJudgmentItems;
  },
  get 'Q-0026-02'() {
    return getProjectsProjectIdJudgmentForm;
  },
  get 'Q-0012-01'() {
    return getProjectsProjectIdWorkItems;
  },
  get 'Q-0012-02'() {
    return getRecordsRecordIdDependencies;
  },
  get 'Q-0012-03'() {
    return getProjectsProjectIdNextWork;
  },
  get 'Q-0012-04'() {
    return getRecordsRecordIdWorkStatus;
  },
  get 'Q-0047-04'() {
    return getProjectsProjectIdDashboard;
  },
  get 'Q-0047-03'() {
    return { get_me_pending: getMePending, get_me_home_summary: getMeHomeSummary };
  },
  get 'Q-0047-07'() {
    return getMeWork;
  },
  get 'Q-0052-01'() {
    return getProjectsProjectIdRisks;
  },
  get 'Q-0052-02'() {
    return getProjectsProjectIdTechDebts;
  },
  get 'Q-0049-02'() {
    return getProjectsProjectIdArchitectureViewsView;
  },
  get 'Q-0049-03'() {
    return getProjectsProjectIdArchitectureDrivers;
  },
  get 'Q-0049-04'() {
    return getProjectsProjectIdArchitectureStructure;
  },
  get 'Q-0049-05'() {
    return getProjectsProjectIdArchitectureStack;
  },
  get 'Q-0048-01'() {
    return getProjectsProjectIdScreens;
  },
  get 'Q-0048-14'() {
    return getProjectsProjectIdDetailedDesignSummary;
  },
  get 'Q-0048-24'() {
    return getProjectsProjectIdDetailedDesignModulesModuleId;
  },
  get 'Q-0048-23'() {
    return getProjectsProjectIdAuthzDesignsMatrix;
  },
  get 'Q-0048-10'() {
    return {
      get_projects_project_id_interfaces_summary: getProjectsProjectIdInterfacesSummary,
      get_projects_project_id_interfaces: getProjectsProjectIdInterfaces,
      get_projects_project_id_interfaces_queries: getProjectsProjectIdInterfacesQueries,
    };
  },
  get 'Q-0048-11'() {
    return {
      get_projects_project_id_interfaces_error_codes: getProjectsProjectIdInterfacesErrorCodes,
      get_records_record_id_interface: getRecordsRecordIdInterface,
      get_records_record_id_interface_links: getRecordsRecordIdInterfaceLinks,
    };
  },
  get 'Q-0019-11'() {
    return getProjectsProjectIdAgentConnections;
  },
} as const;
export const QUERY_OPERATIONS = {
  'Q-0010-01': ['get_public_legal_documents'],
  'Q-0012-01': ['get_projects_project_id_work_items'],
  'Q-0012-02': ['get_records_record_id_dependencies'],
  'Q-0012-03': ['get_projects_project_id_next_work'],
  'Q-0012-04': ['get_records_record_id_work_status'],
  'Q-0017-01': ['get_change_requests_change_request_id_impact_preview'],
  'Q-0019-01': [
    'get_approvals',
    'get_records_record_id_approval_requests',
    'get_projects_project_id_approval_requests',
  ],
  'Q-0019-03': ['get_org_accounts'],
  'Q-0019-04': ['get_org_role_grants'],
  'Q-0019-05': ['get_org_accounts_account_id_activation_codes'],
  'Q-0019-07': ['get_me_accounts'],
  'Q-0019-08': ['get_projects'],
  'Q-0019-09': ['get_audit_logs'],
  'Q-0019-11': ['get_projects_project_id_agent_connections'],
  'Q-0019-12': ['get_me_security', 'get_me_passkeys'],
  'Q-0019-13': ['get_org_roles'],
  'Q-0019-14': ['get_org_policy'],
  'Q-0019-16': ['get_org_teams'],
  'Q-0019-17': ['get_org_accounts_account_id'],
  'Q-0019-18': ['get_me'],
  'Q-0019-19': ['get_projects_project_id_members'],
  'Q-0019-27': ['get_me_data'],
  'Q-0023-01': ['get_projects_project_id_records', 'get_projects_project_id_decisions'],
  'Q-0023-02': ['get_records_record_id', 'get_records_record_id_assignment'],
  'Q-0023-03': ['get_change_requests_change_request_id'],
  'Q-0023-04': ['get_records_record_id_versions_compare'],
  'Q-0023-05': ['get_records_record_id_trace_links'],
  'Q-0023-06': ['get_records_record_id_stale_links'],
  'Q-0023-07': ['get_projects_project_id_change_requests'],
  'Q-0023-08': ['get_projects_project_id_requirements'],
  'Q-0023-10': ['get_projects_project_id_requirement_areas'],
  'Q-0023-11': ['get_projects_project_id_baselines'],
  'Q-0023-12': ['get_baselines_baseline_id'],
  'Q-0023-13': ['get_projects_project_id_baselines_preview'],
  'Q-0023-14': ['get_records_record_id_versions'],
  'Q-0023-15': ['get_records_record_id_referrers'],
  'Q-0026-02': ['get_projects_project_id_judgment_form'],
  'Q-0026-03': ['get_projects_project_id_judgment_items'],
  'Q-0040-01': ['get_ops_reports'],
  'Q-0040-02': ['get_ops_invitations'],
  'Q-0040-04': ['get_ops_service_controls'],
  'Q-0040-09': ['get_public_signup_gate'],
  'Q-0046-01': ['get_projects_project_id_documents_form'],
  'Q-0046-02': ['get_projects_project_id_documents_form_export'],
  'Q-0047-01': ['get_projects_project_id_trace_matrix'],
  'Q-0047-02': ['get_projects_project_id_recheck_targets'],
  'Q-0047-03': ['get_me_pending', 'get_me_home_summary'],
  'Q-0047-04': ['get_projects_project_id_dashboard'],
  'Q-0047-07': ['get_me_work'],
  'Q-0048-01': ['get_projects_project_id_screens'],
  'Q-0048-05': ['get_projects_project_id_data_design_tables'],
  'Q-0048-06': ['get_records_record_id_table_detail'],
  'Q-0048-07': ['get_projects_project_id_data_design_erd'],
  'Q-0048-09': ['get_records_record_id_migration_gaps'],
  'Q-0048-10': [
    'get_projects_project_id_interfaces_summary',
    'get_projects_project_id_interfaces',
    'get_projects_project_id_interfaces_queries',
  ],
  'Q-0048-11': [
    'get_projects_project_id_interfaces_error_codes',
    'get_records_record_id_interface',
    'get_records_record_id_interface_links',
  ],
  'Q-0048-14': ['get_projects_project_id_detailed_design_summary'],
  'Q-0048-16': ['get_records_record_id_capacity_result'],
  'Q-0048-20': ['get_projects_project_id_data_design_modeling_policies'],
  'Q-0048-21': ['get_projects_project_id_data_design_integrity_rules'],
  'Q-0048-22': ['get_records_record_id_drawing_model'],
  'Q-0048-23': ['get_projects_project_id_authz_designs_matrix'],
  'Q-0048-24': ['get_projects_project_id_detailed_design_modules_module_id'],
  'Q-0049-02': ['get_projects_project_id_architecture_views_view'],
  'Q-0049-03': ['get_projects_project_id_architecture_drivers'],
  'Q-0049-04': ['get_projects_project_id_architecture_structure'],
  'Q-0049-05': ['get_projects_project_id_architecture_stack'],
  'Q-0051-01': ['get_projects_project_id_charter'],
  'Q-0051-02': ['get_projects_project_id_stakeholders'],
  'Q-0051-03': ['get_projects_project_id_personas'],
  'Q-0051-04': ['get_projects_project_id_original_requirements'],
  'Q-0051-05': ['get_projects_project_id_business_flows'],
  'Q-0051-06': ['get_projects_project_id_issues_improvements'],
  'Q-0051-07': ['get_projects_project_id_use_cases'],
  'Q-0051-08': ['get_projects_project_id_goals', 'get_records_record_id_measurements'],
  'Q-0052-01': ['get_projects_project_id_risks'],
  'Q-0052-02': ['get_projects_project_id_tech_debts'],
} as const;
export const UNMAPPED_OPERATIONS = [
  'get_actions',
  'get_api_v1_me_permissions',
  'get_org_members',
  'get_projects_project_id',
  'get_projects_project_id_data_design_load_order',
  'get_projects_project_id_export',
  'get_records_record_id_table_composition_preview',
] as const;
export const QUERY_FACTORIES = {
  'Q-0010-01': getPublicLegalDocumentsOptions,
  'Q-0012-01': getProjectsProjectIdWorkItemsOptions,
  'Q-0012-02': getRecordsRecordIdDependenciesOptions,
  'Q-0012-03': getProjectsProjectIdNextWorkOptions,
  'Q-0012-04': getRecordsRecordIdWorkStatusOptions,
  'Q-0017-01': getChangeRequestsChangeRequestIdImpactPreviewOptions,
  'Q-0019-01': {
    get_approvals: getApprovalsOptions,
    get_records_record_id_approval_requests: getRecordsRecordIdApprovalRequestsOptions,
    get_projects_project_id_approval_requests: getProjectsProjectIdApprovalRequestsOptions,
  },
  'Q-0019-03': getOrgAccountsOptions,
  'Q-0019-04': getOrgRoleGrantsOptions,
  'Q-0019-05': getOrgAccountsAccountIdActivationCodesOptions,
  'Q-0019-07': getMeAccountsOptions,
  'Q-0019-08': getProjectsOptions,
  'Q-0019-09': getAuditLogsOptions,
  'Q-0019-11': getProjectsProjectIdAgentConnectionsOptions,
  'Q-0019-12': { get_me_security: getMeSecurityOptions, get_me_passkeys: getMePasskeysOptions },
  'Q-0019-13': getOrgRolesOptions,
  'Q-0019-14': getOrgPolicyOptions,
  'Q-0019-16': getOrgTeamsOptions,
  'Q-0019-17': getOrgAccountsAccountIdOptions,
  'Q-0019-18': getMeOptions,
  'Q-0019-19': getProjectsProjectIdMembersOptions,
  'Q-0019-27': getMeDataOptions,
  'Q-0023-01': {
    get_projects_project_id_records: getProjectsProjectIdRecordsOptions,
    get_projects_project_id_decisions: getProjectsProjectIdDecisionsOptions,
  },
  'Q-0023-02': {
    get_records_record_id: getRecordsRecordIdOptions,
    get_records_record_id_assignment: getRecordsRecordIdAssignmentOptions,
  },
  'Q-0023-03': getChangeRequestsChangeRequestIdOptions,
  'Q-0023-04': getRecordsRecordIdVersionsCompareOptions,
  'Q-0023-05': getRecordsRecordIdTraceLinksOptions,
  'Q-0023-06': getRecordsRecordIdStaleLinksOptions,
  'Q-0023-07': getProjectsProjectIdChangeRequestsOptions,
  'Q-0023-08': getProjectsProjectIdRequirementsOptions,
  'Q-0023-10': getProjectsProjectIdRequirementAreasOptions,
  'Q-0023-11': getProjectsProjectIdBaselinesOptions,
  'Q-0023-12': getBaselinesBaselineIdOptions,
  'Q-0023-13': getProjectsProjectIdBaselinesPreviewOptions,
  'Q-0023-14': getRecordsRecordIdVersionsOptions,
  'Q-0023-15': getRecordsRecordIdReferrersOptions,
  'Q-0026-02': getProjectsProjectIdJudgmentFormOptions,
  'Q-0026-03': getProjectsProjectIdJudgmentItemsOptions,
  'Q-0040-01': getOpsReportsOptions,
  'Q-0040-02': getOpsInvitationsOptions,
  'Q-0040-04': getOpsServiceControlsOptions,
  'Q-0040-09': getPublicSignupGateOptions,
  'Q-0046-01': getProjectsProjectIdDocumentsFormOptions,
  'Q-0046-02': getProjectsProjectIdDocumentsFormExportOptions,
  'Q-0047-01': getProjectsProjectIdTraceMatrixOptions,
  'Q-0047-02': getProjectsProjectIdRecheckTargetsOptions,
  'Q-0047-03': {
    get_me_pending: getMePendingOptions,
    get_me_home_summary: getMeHomeSummaryOptions,
  },
  'Q-0047-04': getProjectsProjectIdDashboardOptions,
  'Q-0047-07': getMeWorkOptions,
  'Q-0048-01': getProjectsProjectIdScreensOptions,
  'Q-0048-05': getProjectsProjectIdDataDesignTablesOptions,
  'Q-0048-06': getRecordsRecordIdTableDetailOptions,
  'Q-0048-07': getProjectsProjectIdDataDesignErdOptions,
  'Q-0048-09': getRecordsRecordIdMigrationGapsOptions,
  'Q-0048-10': {
    get_projects_project_id_interfaces_summary: getProjectsProjectIdInterfacesSummaryOptions,
    get_projects_project_id_interfaces: getProjectsProjectIdInterfacesOptions,
    get_projects_project_id_interfaces_queries: getProjectsProjectIdInterfacesQueriesOptions,
  },
  'Q-0048-11': {
    get_projects_project_id_interfaces_error_codes: getProjectsProjectIdInterfacesErrorCodesOptions,
    get_records_record_id_interface: getRecordsRecordIdInterfaceOptions,
    get_records_record_id_interface_links: getRecordsRecordIdInterfaceLinksOptions,
  },
  'Q-0048-14': getProjectsProjectIdDetailedDesignSummaryOptions,
  'Q-0048-16': getRecordsRecordIdCapacityResultOptions,
  'Q-0048-20': getProjectsProjectIdDataDesignModelingPoliciesOptions,
  'Q-0048-21': getProjectsProjectIdDataDesignIntegrityRulesOptions,
  'Q-0048-22': getRecordsRecordIdDrawingModelOptions,
  'Q-0048-23': getProjectsProjectIdAuthzDesignsMatrixOptions,
  'Q-0048-24': getProjectsProjectIdDetailedDesignModulesModuleIdOptions,
  'Q-0049-02': getProjectsProjectIdArchitectureViewsViewOptions,
  'Q-0049-03': getProjectsProjectIdArchitectureDriversOptions,
  'Q-0049-04': getProjectsProjectIdArchitectureStructureOptions,
  'Q-0049-05': getProjectsProjectIdArchitectureStackOptions,
  'Q-0051-01': getProjectsProjectIdCharterOptions,
  'Q-0051-02': getProjectsProjectIdStakeholdersOptions,
  'Q-0051-03': getProjectsProjectIdPersonasOptions,
  'Q-0051-04': getProjectsProjectIdOriginalRequirementsOptions,
  'Q-0051-05': getProjectsProjectIdBusinessFlowsOptions,
  'Q-0051-06': getProjectsProjectIdIssuesImprovementsOptions,
  'Q-0051-07': getProjectsProjectIdUseCasesOptions,
  'Q-0051-08': {
    get_projects_project_id_goals: getProjectsProjectIdGoalsOptions,
    get_records_record_id_measurements: getRecordsRecordIdMeasurementsOptions,
  },
  'Q-0052-01': getProjectsProjectIdRisksOptions,
  'Q-0052-02': getProjectsProjectIdTechDebtsOptions,
} as const;
type QuerySettings = { enabled?: boolean; retry?: boolean; staleTime?: number; gcTime?: number };
export function qOptions(
  id: 'Q-0010-01',
  ...args: Parameters<typeof getPublicLegalDocumentsOptions>
): ReturnType<typeof getPublicLegalDocumentsOptions>;
export function qOptions(
  id: 'Q-0012-01',
  ...args: Parameters<typeof getProjectsProjectIdWorkItemsOptions>
): ReturnType<typeof getProjectsProjectIdWorkItemsOptions>;
export function qOptions(
  id: 'Q-0012-02',
  ...args: Parameters<typeof getRecordsRecordIdDependenciesOptions>
): ReturnType<typeof getRecordsRecordIdDependenciesOptions>;
export function qOptions(
  id: 'Q-0012-03',
  ...args: Parameters<typeof getProjectsProjectIdNextWorkOptions>
): ReturnType<typeof getProjectsProjectIdNextWorkOptions>;
export function qOptions(
  id: 'Q-0012-04',
  ...args: Parameters<typeof getRecordsRecordIdWorkStatusOptions>
): ReturnType<typeof getRecordsRecordIdWorkStatusOptions>;
export function qOptions(
  id: 'Q-0017-01',
  ...args: Parameters<typeof getChangeRequestsChangeRequestIdImpactPreviewOptions>
): ReturnType<typeof getChangeRequestsChangeRequestIdImpactPreviewOptions>;
export function qOptions(
  id: 'Q-0019-01',
  operation: 'get_approvals',
  ...args: Parameters<typeof getApprovalsOptions>
): ReturnType<typeof getApprovalsOptions>;
export function qOptions(
  id: 'Q-0019-01',
  operation: 'get_records_record_id_approval_requests',
  ...args: Parameters<typeof getRecordsRecordIdApprovalRequestsOptions>
): ReturnType<typeof getRecordsRecordIdApprovalRequestsOptions>;
export function qOptions(
  id: 'Q-0019-01',
  operation: 'get_projects_project_id_approval_requests',
  ...args: Parameters<typeof getProjectsProjectIdApprovalRequestsOptions>
): ReturnType<typeof getProjectsProjectIdApprovalRequestsOptions>;
export function qOptions(
  id: 'Q-0019-03',
  ...args: Parameters<typeof getOrgAccountsOptions>
): ReturnType<typeof getOrgAccountsOptions>;
export function qOptions(
  id: 'Q-0019-04',
  ...args: Parameters<typeof getOrgRoleGrantsOptions>
): ReturnType<typeof getOrgRoleGrantsOptions>;
export function qOptions(
  id: 'Q-0019-05',
  ...args: Parameters<typeof getOrgAccountsAccountIdActivationCodesOptions>
): ReturnType<typeof getOrgAccountsAccountIdActivationCodesOptions>;
export function qOptions(
  id: 'Q-0019-07',
  ...args: Parameters<typeof getMeAccountsOptions>
): ReturnType<typeof getMeAccountsOptions>;
export function qOptions(
  id: 'Q-0019-08',
  ...args: Parameters<typeof getProjectsOptions>
): ReturnType<typeof getProjectsOptions>;
export function qOptions(
  id: 'Q-0019-09',
  ...args: Parameters<typeof getAuditLogsOptions>
): ReturnType<typeof getAuditLogsOptions>;
export function qOptions(
  id: 'Q-0019-11',
  ...args: Parameters<typeof getProjectsProjectIdAgentConnectionsOptions>
): ReturnType<typeof getProjectsProjectIdAgentConnectionsOptions>;
export function qOptions(
  id: 'Q-0019-12',
  operation: 'get_me_security',
  ...args: Parameters<typeof getMeSecurityOptions>
): ReturnType<typeof getMeSecurityOptions>;
export function qOptions(
  id: 'Q-0019-12',
  operation: 'get_me_passkeys',
  ...args: Parameters<typeof getMePasskeysOptions>
): ReturnType<typeof getMePasskeysOptions>;
export function qOptions(
  id: 'Q-0019-13',
  ...args: Parameters<typeof getOrgRolesOptions>
): ReturnType<typeof getOrgRolesOptions>;
export function qOptions(
  id: 'Q-0019-14',
  ...args: Parameters<typeof getOrgPolicyOptions>
): ReturnType<typeof getOrgPolicyOptions>;
export function qOptions(
  id: 'Q-0019-16',
  ...args: Parameters<typeof getOrgTeamsOptions>
): ReturnType<typeof getOrgTeamsOptions>;
export function qOptions(
  id: 'Q-0019-17',
  ...args: Parameters<typeof getOrgAccountsAccountIdOptions>
): ReturnType<typeof getOrgAccountsAccountIdOptions>;
export function qOptions(
  id: 'Q-0019-18',
  ...args: Parameters<typeof getMeOptions>
): ReturnType<typeof getMeOptions>;
export function qOptions(
  id: 'Q-0019-19',
  ...args: Parameters<typeof getProjectsProjectIdMembersOptions>
): ReturnType<typeof getProjectsProjectIdMembersOptions>;
export function qOptions(
  id: 'Q-0019-27',
  ...args: Parameters<typeof getMeDataOptions>
): ReturnType<typeof getMeDataOptions>;
export function qOptions(
  id: 'Q-0023-01',
  operation: 'get_projects_project_id_records',
  ...args: Parameters<typeof getProjectsProjectIdRecordsOptions>
): ReturnType<typeof getProjectsProjectIdRecordsOptions>;
export function qOptions(
  id: 'Q-0023-01',
  operation: 'get_projects_project_id_decisions',
  ...args: Parameters<typeof getProjectsProjectIdDecisionsOptions>
): ReturnType<typeof getProjectsProjectIdDecisionsOptions>;
export function qOptions(
  id: 'Q-0023-02',
  operation: 'get_records_record_id',
  ...args: Parameters<typeof getRecordsRecordIdOptions>
): ReturnType<typeof getRecordsRecordIdOptions>;
export function qOptions(
  id: 'Q-0023-02',
  operation: 'get_records_record_id_assignment',
  ...args: Parameters<typeof getRecordsRecordIdAssignmentOptions>
): ReturnType<typeof getRecordsRecordIdAssignmentOptions>;
export function qOptions(
  id: 'Q-0023-03',
  ...args: Parameters<typeof getChangeRequestsChangeRequestIdOptions>
): ReturnType<typeof getChangeRequestsChangeRequestIdOptions>;
export function qOptions(
  id: 'Q-0023-04',
  ...args: Parameters<typeof getRecordsRecordIdVersionsCompareOptions>
): ReturnType<typeof getRecordsRecordIdVersionsCompareOptions>;
export function qOptions(
  id: 'Q-0023-05',
  ...args: Parameters<typeof getRecordsRecordIdTraceLinksOptions>
): ReturnType<typeof getRecordsRecordIdTraceLinksOptions>;
export function qOptions(
  id: 'Q-0023-06',
  ...args: Parameters<typeof getRecordsRecordIdStaleLinksOptions>
): ReturnType<typeof getRecordsRecordIdStaleLinksOptions>;
export function qOptions(
  id: 'Q-0023-07',
  ...args: Parameters<typeof getProjectsProjectIdChangeRequestsOptions>
): ReturnType<typeof getProjectsProjectIdChangeRequestsOptions>;
export function qOptions(
  id: 'Q-0023-08',
  ...args: Parameters<typeof getProjectsProjectIdRequirementsOptions>
): ReturnType<typeof getProjectsProjectIdRequirementsOptions>;
export function qOptions(
  id: 'Q-0023-10',
  ...args: Parameters<typeof getProjectsProjectIdRequirementAreasOptions>
): ReturnType<typeof getProjectsProjectIdRequirementAreasOptions>;
export function qOptions(
  id: 'Q-0023-11',
  ...args: Parameters<typeof getProjectsProjectIdBaselinesOptions>
): ReturnType<typeof getProjectsProjectIdBaselinesOptions>;
export function qOptions(
  id: 'Q-0023-12',
  ...args: Parameters<typeof getBaselinesBaselineIdOptions>
): ReturnType<typeof getBaselinesBaselineIdOptions>;
export function qOptions(
  id: 'Q-0023-13',
  ...args: Parameters<typeof getProjectsProjectIdBaselinesPreviewOptions>
): ReturnType<typeof getProjectsProjectIdBaselinesPreviewOptions>;
export function qOptions(
  id: 'Q-0023-14',
  ...args: Parameters<typeof getRecordsRecordIdVersionsOptions>
): ReturnType<typeof getRecordsRecordIdVersionsOptions>;
export function qOptions(
  id: 'Q-0023-15',
  ...args: Parameters<typeof getRecordsRecordIdReferrersOptions>
): ReturnType<typeof getRecordsRecordIdReferrersOptions>;
export function qOptions(
  id: 'Q-0026-02',
  ...args: Parameters<typeof getProjectsProjectIdJudgmentFormOptions>
): ReturnType<typeof getProjectsProjectIdJudgmentFormOptions>;
export function qOptions(
  id: 'Q-0026-03',
  ...args: Parameters<typeof getProjectsProjectIdJudgmentItemsOptions>
): ReturnType<typeof getProjectsProjectIdJudgmentItemsOptions>;
export function qOptions(
  id: 'Q-0040-01',
  ...args: Parameters<typeof getOpsReportsOptions>
): ReturnType<typeof getOpsReportsOptions>;
export function qOptions(
  id: 'Q-0040-02',
  ...args: Parameters<typeof getOpsInvitationsOptions>
): ReturnType<typeof getOpsInvitationsOptions>;
export function qOptions(
  id: 'Q-0040-04',
  ...args: Parameters<typeof getOpsServiceControlsOptions>
): ReturnType<typeof getOpsServiceControlsOptions>;
export function qOptions(
  id: 'Q-0040-09',
  ...args: Parameters<typeof getPublicSignupGateOptions>
): ReturnType<typeof getPublicSignupGateOptions>;
export function qOptions(
  id: 'Q-0046-01',
  ...args: Parameters<typeof getProjectsProjectIdDocumentsFormOptions>
): ReturnType<typeof getProjectsProjectIdDocumentsFormOptions>;
export function qOptions(
  id: 'Q-0046-02',
  ...args: Parameters<typeof getProjectsProjectIdDocumentsFormExportOptions>
): ReturnType<typeof getProjectsProjectIdDocumentsFormExportOptions>;
export function qOptions(
  id: 'Q-0047-01',
  ...args: Parameters<typeof getProjectsProjectIdTraceMatrixOptions>
): ReturnType<typeof getProjectsProjectIdTraceMatrixOptions>;
export function qOptions(
  id: 'Q-0047-02',
  ...args: Parameters<typeof getProjectsProjectIdRecheckTargetsOptions>
): ReturnType<typeof getProjectsProjectIdRecheckTargetsOptions>;
export function qOptions(
  id: 'Q-0047-03',
  operation: 'get_me_pending',
  ...args: Parameters<typeof getMePendingOptions>
): ReturnType<typeof getMePendingOptions>;
export function qOptions(
  id: 'Q-0047-03',
  operation: 'get_me_home_summary',
  ...args: Parameters<typeof getMeHomeSummaryOptions>
): ReturnType<typeof getMeHomeSummaryOptions>;
export function qOptions(
  id: 'Q-0047-04',
  ...args: Parameters<typeof getProjectsProjectIdDashboardOptions>
): ReturnType<typeof getProjectsProjectIdDashboardOptions>;
export function qOptions(
  id: 'Q-0047-07',
  ...args: Parameters<typeof getMeWorkOptions>
): ReturnType<typeof getMeWorkOptions>;
export function qOptions(
  id: 'Q-0048-01',
  ...args: Parameters<typeof getProjectsProjectIdScreensOptions>
): ReturnType<typeof getProjectsProjectIdScreensOptions>;
export function qOptions(
  id: 'Q-0048-05',
  ...args: Parameters<typeof getProjectsProjectIdDataDesignTablesOptions>
): ReturnType<typeof getProjectsProjectIdDataDesignTablesOptions>;
export function qOptions(
  id: 'Q-0048-06',
  ...args: Parameters<typeof getRecordsRecordIdTableDetailOptions>
): ReturnType<typeof getRecordsRecordIdTableDetailOptions>;
export function qOptions(
  id: 'Q-0048-07',
  ...args: Parameters<typeof getProjectsProjectIdDataDesignErdOptions>
): ReturnType<typeof getProjectsProjectIdDataDesignErdOptions>;
export function qOptions(
  id: 'Q-0048-09',
  ...args: Parameters<typeof getRecordsRecordIdMigrationGapsOptions>
): ReturnType<typeof getRecordsRecordIdMigrationGapsOptions>;
export function qOptions(
  id: 'Q-0048-10',
  operation: 'get_projects_project_id_interfaces_summary',
  ...args: Parameters<typeof getProjectsProjectIdInterfacesSummaryOptions>
): ReturnType<typeof getProjectsProjectIdInterfacesSummaryOptions>;
export function qOptions(
  id: 'Q-0048-10',
  operation: 'get_projects_project_id_interfaces',
  ...args: Parameters<typeof getProjectsProjectIdInterfacesOptions>
): ReturnType<typeof getProjectsProjectIdInterfacesOptions>;
export function qOptions(
  id: 'Q-0048-10',
  operation: 'get_projects_project_id_interfaces_queries',
  ...args: Parameters<typeof getProjectsProjectIdInterfacesQueriesOptions>
): ReturnType<typeof getProjectsProjectIdInterfacesQueriesOptions>;
export function qOptions(
  id: 'Q-0048-11',
  operation: 'get_projects_project_id_interfaces_error_codes',
  ...args: Parameters<typeof getProjectsProjectIdInterfacesErrorCodesOptions>
): ReturnType<typeof getProjectsProjectIdInterfacesErrorCodesOptions>;
export function qOptions(
  id: 'Q-0048-11',
  operation: 'get_records_record_id_interface',
  ...args: Parameters<typeof getRecordsRecordIdInterfaceOptions>
): ReturnType<typeof getRecordsRecordIdInterfaceOptions>;
export function qOptions(
  id: 'Q-0048-11',
  operation: 'get_records_record_id_interface_links',
  ...args: Parameters<typeof getRecordsRecordIdInterfaceLinksOptions>
): ReturnType<typeof getRecordsRecordIdInterfaceLinksOptions>;
export function qOptions(
  id: 'Q-0048-14',
  ...args: Parameters<typeof getProjectsProjectIdDetailedDesignSummaryOptions>
): ReturnType<typeof getProjectsProjectIdDetailedDesignSummaryOptions>;
export function qOptions(
  id: 'Q-0048-16',
  ...args: Parameters<typeof getRecordsRecordIdCapacityResultOptions>
): ReturnType<typeof getRecordsRecordIdCapacityResultOptions>;
export function qOptions(
  id: 'Q-0048-20',
  ...args: Parameters<typeof getProjectsProjectIdDataDesignModelingPoliciesOptions>
): ReturnType<typeof getProjectsProjectIdDataDesignModelingPoliciesOptions>;
export function qOptions(
  id: 'Q-0048-21',
  ...args: Parameters<typeof getProjectsProjectIdDataDesignIntegrityRulesOptions>
): ReturnType<typeof getProjectsProjectIdDataDesignIntegrityRulesOptions>;
export function qOptions(
  id: 'Q-0048-22',
  ...args: Parameters<typeof getRecordsRecordIdDrawingModelOptions>
): ReturnType<typeof getRecordsRecordIdDrawingModelOptions>;
export function qOptions(
  id: 'Q-0048-23',
  ...args: Parameters<typeof getProjectsProjectIdAuthzDesignsMatrixOptions>
): ReturnType<typeof getProjectsProjectIdAuthzDesignsMatrixOptions>;
export function qOptions(
  id: 'Q-0048-24',
  ...args: Parameters<typeof getProjectsProjectIdDetailedDesignModulesModuleIdOptions>
): ReturnType<typeof getProjectsProjectIdDetailedDesignModulesModuleIdOptions>;
export function qOptions(
  id: 'Q-0049-02',
  ...args: Parameters<typeof getProjectsProjectIdArchitectureViewsViewOptions>
): ReturnType<typeof getProjectsProjectIdArchitectureViewsViewOptions>;
export function qOptions(
  id: 'Q-0049-03',
  ...args: Parameters<typeof getProjectsProjectIdArchitectureDriversOptions>
): ReturnType<typeof getProjectsProjectIdArchitectureDriversOptions>;
export function qOptions(
  id: 'Q-0049-04',
  ...args: Parameters<typeof getProjectsProjectIdArchitectureStructureOptions>
): ReturnType<typeof getProjectsProjectIdArchitectureStructureOptions>;
export function qOptions(
  id: 'Q-0049-05',
  ...args: Parameters<typeof getProjectsProjectIdArchitectureStackOptions>
): ReturnType<typeof getProjectsProjectIdArchitectureStackOptions>;
export function qOptions(
  id: 'Q-0051-01',
  ...args: Parameters<typeof getProjectsProjectIdCharterOptions>
): ReturnType<typeof getProjectsProjectIdCharterOptions>;
export function qOptions(
  id: 'Q-0051-02',
  ...args: Parameters<typeof getProjectsProjectIdStakeholdersOptions>
): ReturnType<typeof getProjectsProjectIdStakeholdersOptions>;
export function qOptions(
  id: 'Q-0051-03',
  ...args: Parameters<typeof getProjectsProjectIdPersonasOptions>
): ReturnType<typeof getProjectsProjectIdPersonasOptions>;
export function qOptions(
  id: 'Q-0051-04',
  ...args: Parameters<typeof getProjectsProjectIdOriginalRequirementsOptions>
): ReturnType<typeof getProjectsProjectIdOriginalRequirementsOptions>;
export function qOptions(
  id: 'Q-0051-05',
  ...args: Parameters<typeof getProjectsProjectIdBusinessFlowsOptions>
): ReturnType<typeof getProjectsProjectIdBusinessFlowsOptions>;
export function qOptions(
  id: 'Q-0051-06',
  ...args: Parameters<typeof getProjectsProjectIdIssuesImprovementsOptions>
): ReturnType<typeof getProjectsProjectIdIssuesImprovementsOptions>;
export function qOptions(
  id: 'Q-0051-07',
  ...args: Parameters<typeof getProjectsProjectIdUseCasesOptions>
): ReturnType<typeof getProjectsProjectIdUseCasesOptions>;
export function qOptions(
  id: 'Q-0051-08',
  operation: 'get_projects_project_id_goals',
  ...args: Parameters<typeof getProjectsProjectIdGoalsOptions>
): ReturnType<typeof getProjectsProjectIdGoalsOptions>;
export function qOptions(
  id: 'Q-0051-08',
  operation: 'get_records_record_id_measurements',
  ...args: Parameters<typeof getRecordsRecordIdMeasurementsOptions>
): ReturnType<typeof getRecordsRecordIdMeasurementsOptions>;
export function qOptions(
  id: 'Q-0052-01',
  ...args: Parameters<typeof getProjectsProjectIdRisksOptions>
): ReturnType<typeof getProjectsProjectIdRisksOptions>;
export function qOptions(
  id: 'Q-0052-02',
  ...args: Parameters<typeof getProjectsProjectIdTechDebtsOptions>
): ReturnType<typeof getProjectsProjectIdTechDebtsOptions>;
export function qOptions(id: keyof typeof QUERY_FACTORIES, ...args: unknown[]): unknown {
  const entry = QUERY_FACTORIES[id];
  const factory = typeof entry === 'function' ? entry : entry[args.shift() as keyof typeof entry];
  if (!factory) throw new Error('조회 연산 선택 필요');
  return (factory as (...values: unknown[]) => unknown)(...args);
}
const QUERY_HOOKS = {
  'Q-0040-09': useGetPublicSignupGate,
  'Q-0010-01': useGetPublicLegalDocuments,
  'Q-0019-07': useGetMeAccounts,
  'Q-0019-18': useGetMe,
  'Q-0019-27': useGetMeData,
  'Q-0019-03': useGetOrgAccounts,
  'Q-0019-17': useGetOrgAccountsAccountId,
  'Q-0019-05': useGetOrgAccountsAccountIdActivationCodes,
  'Q-0019-16': useGetOrgTeams,
  'Q-0019-14': useGetOrgPolicy,
  'Q-0019-08': useGetProjects,
  'Q-0019-19': useGetProjectsProjectIdMembers,
  'Q-0019-13': useGetOrgRoles,
  'Q-0019-04': useGetOrgRoleGrants,
  'Q-0019-09': useGetAuditLogs,
  'Q-0023-14': useGetRecordsRecordIdVersions,
  'Q-0023-04': useGetRecordsRecordIdVersionsCompare,
  'Q-0023-07': useGetProjectsProjectIdChangeRequests,
  'Q-0023-03': useGetChangeRequestsChangeRequestId,
  'Q-0047-02': useGetProjectsProjectIdRecheckTargets,
  'Q-0023-05': useGetRecordsRecordIdTraceLinks,
  'Q-0023-06': useGetRecordsRecordIdStaleLinks,
  'Q-0023-15': useGetRecordsRecordIdReferrers,
  'Q-0047-01': useGetProjectsProjectIdTraceMatrix,
  'Q-0023-11': useGetProjectsProjectIdBaselines,
  'Q-0023-13': useGetProjectsProjectIdBaselinesPreview,
  'Q-0023-12': useGetBaselinesBaselineId,
  'Q-0046-01': useGetProjectsProjectIdDocumentsForm,
  'Q-0046-02': useGetProjectsProjectIdDocumentsFormExport,
  'Q-0023-10': useGetProjectsProjectIdRequirementAreas,
  'Q-0023-08': useGetProjectsProjectIdRequirements,
  'Q-0051-01': useGetProjectsProjectIdCharter,
  'Q-0051-02': useGetProjectsProjectIdStakeholders,
  'Q-0051-03': useGetProjectsProjectIdPersonas,
  'Q-0051-04': useGetProjectsProjectIdOriginalRequirements,
  'Q-0051-05': useGetProjectsProjectIdBusinessFlows,
  'Q-0051-06': useGetProjectsProjectIdIssuesImprovements,
  'Q-0051-07': useGetProjectsProjectIdUseCases,
  'Q-0048-05': useGetProjectsProjectIdDataDesignTables,
  'Q-0048-06': useGetRecordsRecordIdTableDetail,
  'Q-0048-22': useGetRecordsRecordIdDrawingModel,
  'Q-0048-07': useGetProjectsProjectIdDataDesignErd,
  'Q-0048-16': useGetRecordsRecordIdCapacityResult,
  'Q-0048-09': useGetRecordsRecordIdMigrationGaps,
  'Q-0048-20': useGetProjectsProjectIdDataDesignModelingPolicies,
  'Q-0048-21': useGetProjectsProjectIdDataDesignIntegrityRules,
  'Q-0017-01': useGetChangeRequestsChangeRequestIdImpactPreview,
  'Q-0040-04': useGetOpsServiceControls,
  'Q-0040-02': useGetOpsInvitations,
  'Q-0040-01': useGetOpsReports,
  'Q-0026-03': useGetProjectsProjectIdJudgmentItems,
  'Q-0026-02': useGetProjectsProjectIdJudgmentForm,
  'Q-0012-01': useGetProjectsProjectIdWorkItems,
  'Q-0012-02': useGetRecordsRecordIdDependencies,
  'Q-0012-03': useGetProjectsProjectIdNextWork,
  'Q-0012-04': useGetRecordsRecordIdWorkStatus,
  'Q-0047-04': useGetProjectsProjectIdDashboard,
  'Q-0047-07': useGetMeWork,
  'Q-0052-01': useGetProjectsProjectIdRisks,
  'Q-0052-02': useGetProjectsProjectIdTechDebts,
  'Q-0049-02': useGetProjectsProjectIdArchitectureViewsView,
  'Q-0049-03': useGetProjectsProjectIdArchitectureDrivers,
  'Q-0049-04': useGetProjectsProjectIdArchitectureStructure,
  'Q-0049-05': useGetProjectsProjectIdArchitectureStack,
  'Q-0048-01': useGetProjectsProjectIdScreens,
  'Q-0048-14': useGetProjectsProjectIdDetailedDesignSummary,
  'Q-0048-24': useGetProjectsProjectIdDetailedDesignModulesModuleId,
  'Q-0048-23': useGetProjectsProjectIdAuthzDesignsMatrix,
  'Q-0019-11': useGetProjectsProjectIdAgentConnections,
} as const;
function useGetPublicSignupGate(
  options: Parameters<typeof getPublicSignupGateOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getPublicSignupGateOptions(options), ...settings });
}
function useGetPublicLegalDocuments(
  options: Parameters<typeof getPublicLegalDocumentsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getPublicLegalDocumentsOptions(options), ...settings });
}
function useGetMeAccounts(
  options: Parameters<typeof getMeAccountsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getMeAccountsOptions(options), ...settings });
}
function useGetMe(options: Parameters<typeof getMeOptions>[0], settings?: QuerySettings) {
  return useQuery({ ...getMeOptions(options), ...settings });
}
function useGetMeData(options: Parameters<typeof getMeDataOptions>[0], settings?: QuerySettings) {
  return useQuery({ ...getMeDataOptions(options), ...settings });
}
function useGetOrgAccounts(
  options: Parameters<typeof getOrgAccountsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getOrgAccountsOptions(options), ...settings });
}
function useGetOrgAccountsAccountId(
  options: Parameters<typeof getOrgAccountsAccountIdOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getOrgAccountsAccountIdOptions(options), ...settings });
}
function useGetOrgAccountsAccountIdActivationCodes(
  options: Parameters<typeof getOrgAccountsAccountIdActivationCodesOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getOrgAccountsAccountIdActivationCodesOptions(options), ...settings });
}
function useGetOrgTeams(
  options: Parameters<typeof getOrgTeamsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getOrgTeamsOptions(options), ...settings });
}
function useGetOrgPolicy(
  options: Parameters<typeof getOrgPolicyOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getOrgPolicyOptions(options), ...settings });
}
function useGetProjects(
  options: Parameters<typeof getProjectsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsOptions(options), ...settings });
}
function useGetProjectsProjectIdMembers(
  options: Parameters<typeof getProjectsProjectIdMembersOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdMembersOptions(options), ...settings });
}
function useGetOrgRoles(
  options: Parameters<typeof getOrgRolesOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getOrgRolesOptions(options), ...settings });
}
function useGetOrgRoleGrants(
  options: Parameters<typeof getOrgRoleGrantsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getOrgRoleGrantsOptions(options), ...settings });
}
function useGetAuditLogs(
  options: Parameters<typeof getAuditLogsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getAuditLogsOptions(options), ...settings });
}
function useGetRecordsRecordIdVersions(
  options: Parameters<typeof getRecordsRecordIdVersionsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getRecordsRecordIdVersionsOptions(options), ...settings });
}
function useGetRecordsRecordIdVersionsCompare(
  options: Parameters<typeof getRecordsRecordIdVersionsCompareOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getRecordsRecordIdVersionsCompareOptions(options), ...settings });
}
function useGetProjectsProjectIdChangeRequests(
  options: Parameters<typeof getProjectsProjectIdChangeRequestsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdChangeRequestsOptions(options), ...settings });
}
function useGetChangeRequestsChangeRequestId(
  options: Parameters<typeof getChangeRequestsChangeRequestIdOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getChangeRequestsChangeRequestIdOptions(options), ...settings });
}
function useGetProjectsProjectIdRecheckTargets(
  options: Parameters<typeof getProjectsProjectIdRecheckTargetsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdRecheckTargetsOptions(options), ...settings });
}
function useGetRecordsRecordIdTraceLinks(
  options: Parameters<typeof getRecordsRecordIdTraceLinksOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getRecordsRecordIdTraceLinksOptions(options), ...settings });
}
function useGetRecordsRecordIdStaleLinks(
  options: Parameters<typeof getRecordsRecordIdStaleLinksOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getRecordsRecordIdStaleLinksOptions(options), ...settings });
}
function useGetRecordsRecordIdReferrers(
  options: Parameters<typeof getRecordsRecordIdReferrersOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getRecordsRecordIdReferrersOptions(options), ...settings });
}
function useGetProjectsProjectIdTraceMatrix(
  options: Parameters<typeof getProjectsProjectIdTraceMatrixOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdTraceMatrixOptions(options), ...settings });
}
function useGetProjectsProjectIdBaselines(
  options: Parameters<typeof getProjectsProjectIdBaselinesOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdBaselinesOptions(options), ...settings });
}
function useGetProjectsProjectIdBaselinesPreview(
  options: Parameters<typeof getProjectsProjectIdBaselinesPreviewOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdBaselinesPreviewOptions(options), ...settings });
}
function useGetBaselinesBaselineId(
  options: Parameters<typeof getBaselinesBaselineIdOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getBaselinesBaselineIdOptions(options), ...settings });
}
function useGetProjectsProjectIdDocumentsForm(
  options: Parameters<typeof getProjectsProjectIdDocumentsFormOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdDocumentsFormOptions(options), ...settings });
}
function useGetProjectsProjectIdDocumentsFormExport(
  options: Parameters<typeof getProjectsProjectIdDocumentsFormExportOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdDocumentsFormExportOptions(options), ...settings });
}
function useGetProjectsProjectIdRequirementAreas(
  options: Parameters<typeof getProjectsProjectIdRequirementAreasOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdRequirementAreasOptions(options), ...settings });
}
function useGetProjectsProjectIdRequirements(
  options: Parameters<typeof getProjectsProjectIdRequirementsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdRequirementsOptions(options), ...settings });
}
function useGetProjectsProjectIdCharter(
  options: Parameters<typeof getProjectsProjectIdCharterOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdCharterOptions(options), ...settings });
}
function useGetProjectsProjectIdStakeholders(
  options: Parameters<typeof getProjectsProjectIdStakeholdersOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdStakeholdersOptions(options), ...settings });
}
function useGetProjectsProjectIdPersonas(
  options: Parameters<typeof getProjectsProjectIdPersonasOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdPersonasOptions(options), ...settings });
}
function useGetProjectsProjectIdOriginalRequirements(
  options: Parameters<typeof getProjectsProjectIdOriginalRequirementsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdOriginalRequirementsOptions(options), ...settings });
}
function useGetProjectsProjectIdBusinessFlows(
  options: Parameters<typeof getProjectsProjectIdBusinessFlowsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdBusinessFlowsOptions(options), ...settings });
}
function useGetProjectsProjectIdIssuesImprovements(
  options: Parameters<typeof getProjectsProjectIdIssuesImprovementsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdIssuesImprovementsOptions(options), ...settings });
}
function useGetProjectsProjectIdUseCases(
  options: Parameters<typeof getProjectsProjectIdUseCasesOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdUseCasesOptions(options), ...settings });
}
function useGetProjectsProjectIdDataDesignTables(
  options: Parameters<typeof getProjectsProjectIdDataDesignTablesOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdDataDesignTablesOptions(options), ...settings });
}
function useGetRecordsRecordIdTableDetail(
  options: Parameters<typeof getRecordsRecordIdTableDetailOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getRecordsRecordIdTableDetailOptions(options), ...settings });
}
function useGetRecordsRecordIdDrawingModel(
  options: Parameters<typeof getRecordsRecordIdDrawingModelOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getRecordsRecordIdDrawingModelOptions(options), ...settings });
}
function useGetProjectsProjectIdDataDesignErd(
  options: Parameters<typeof getProjectsProjectIdDataDesignErdOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdDataDesignErdOptions(options), ...settings });
}
function useGetRecordsRecordIdCapacityResult(
  options: Parameters<typeof getRecordsRecordIdCapacityResultOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getRecordsRecordIdCapacityResultOptions(options), ...settings });
}
function useGetRecordsRecordIdMigrationGaps(
  options: Parameters<typeof getRecordsRecordIdMigrationGapsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getRecordsRecordIdMigrationGapsOptions(options), ...settings });
}
function useGetProjectsProjectIdDataDesignModelingPolicies(
  options: Parameters<typeof getProjectsProjectIdDataDesignModelingPoliciesOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({
    ...getProjectsProjectIdDataDesignModelingPoliciesOptions(options),
    ...settings,
  });
}
function useGetProjectsProjectIdDataDesignIntegrityRules(
  options: Parameters<typeof getProjectsProjectIdDataDesignIntegrityRulesOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdDataDesignIntegrityRulesOptions(options), ...settings });
}
function useGetChangeRequestsChangeRequestIdImpactPreview(
  options: Parameters<typeof getChangeRequestsChangeRequestIdImpactPreviewOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({
    ...getChangeRequestsChangeRequestIdImpactPreviewOptions(options),
    ...settings,
  });
}
function useGetOpsServiceControls(
  options: Parameters<typeof getOpsServiceControlsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getOpsServiceControlsOptions(options), ...settings });
}
function useGetOpsInvitations(
  options: Parameters<typeof getOpsInvitationsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getOpsInvitationsOptions(options), ...settings });
}
function useGetOpsReports(
  options: Parameters<typeof getOpsReportsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getOpsReportsOptions(options), ...settings });
}
function useGetProjectsProjectIdJudgmentItems(
  options: Parameters<typeof getProjectsProjectIdJudgmentItemsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdJudgmentItemsOptions(options), ...settings });
}
function useGetProjectsProjectIdJudgmentForm(
  options: Parameters<typeof getProjectsProjectIdJudgmentFormOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdJudgmentFormOptions(options), ...settings });
}
function useGetProjectsProjectIdWorkItems(
  options: Parameters<typeof getProjectsProjectIdWorkItemsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdWorkItemsOptions(options), ...settings });
}
function useGetRecordsRecordIdDependencies(
  options: Parameters<typeof getRecordsRecordIdDependenciesOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getRecordsRecordIdDependenciesOptions(options), ...settings });
}
function useGetProjectsProjectIdNextWork(
  options: Parameters<typeof getProjectsProjectIdNextWorkOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdNextWorkOptions(options), ...settings });
}
function useGetRecordsRecordIdWorkStatus(
  options: Parameters<typeof getRecordsRecordIdWorkStatusOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getRecordsRecordIdWorkStatusOptions(options), ...settings });
}
function useGetProjectsProjectIdDashboard(
  options: Parameters<typeof getProjectsProjectIdDashboardOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdDashboardOptions(options), ...settings });
}
function useGetMeWork(options: Parameters<typeof getMeWorkOptions>[0], settings?: QuerySettings) {
  return useQuery({ ...getMeWorkOptions(options), ...settings });
}
function useGetProjectsProjectIdRisks(
  options: Parameters<typeof getProjectsProjectIdRisksOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdRisksOptions(options), ...settings });
}
function useGetProjectsProjectIdTechDebts(
  options: Parameters<typeof getProjectsProjectIdTechDebtsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdTechDebtsOptions(options), ...settings });
}
function useGetProjectsProjectIdArchitectureViewsView(
  options: Parameters<typeof getProjectsProjectIdArchitectureViewsViewOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdArchitectureViewsViewOptions(options), ...settings });
}
function useGetProjectsProjectIdArchitectureDrivers(
  options: Parameters<typeof getProjectsProjectIdArchitectureDriversOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdArchitectureDriversOptions(options), ...settings });
}
function useGetProjectsProjectIdArchitectureStructure(
  options: Parameters<typeof getProjectsProjectIdArchitectureStructureOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdArchitectureStructureOptions(options), ...settings });
}
function useGetProjectsProjectIdArchitectureStack(
  options: Parameters<typeof getProjectsProjectIdArchitectureStackOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdArchitectureStackOptions(options), ...settings });
}
function useGetProjectsProjectIdScreens(
  options: Parameters<typeof getProjectsProjectIdScreensOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdScreensOptions(options), ...settings });
}
function useGetProjectsProjectIdDetailedDesignSummary(
  options: Parameters<typeof getProjectsProjectIdDetailedDesignSummaryOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdDetailedDesignSummaryOptions(options), ...settings });
}
function useGetProjectsProjectIdDetailedDesignModulesModuleId(
  options: Parameters<typeof getProjectsProjectIdDetailedDesignModulesModuleIdOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({
    ...getProjectsProjectIdDetailedDesignModulesModuleIdOptions(options),
    ...settings,
  });
}
function useGetProjectsProjectIdAuthzDesignsMatrix(
  options: Parameters<typeof getProjectsProjectIdAuthzDesignsMatrixOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdAuthzDesignsMatrixOptions(options), ...settings });
}
function useGetProjectsProjectIdAgentConnections(
  options: Parameters<typeof getProjectsProjectIdAgentConnectionsOptions>[0],
  settings?: QuerySettings,
) {
  return useQuery({ ...getProjectsProjectIdAgentConnectionsOptions(options), ...settings });
}
export function useQ(
  id: 'Q-0040-09',
  options: Parameters<typeof getPublicSignupGateOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetPublicSignupGate>;
export function useQ(
  id: 'Q-0010-01',
  options: Parameters<typeof getPublicLegalDocumentsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetPublicLegalDocuments>;
export function useQ(
  id: 'Q-0019-07',
  options: Parameters<typeof getMeAccountsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetMeAccounts>;
export function useQ(
  id: 'Q-0019-18',
  options: Parameters<typeof getMeOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetMe>;
export function useQ(
  id: 'Q-0019-27',
  options: Parameters<typeof getMeDataOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetMeData>;
export function useQ(
  id: 'Q-0019-03',
  options: Parameters<typeof getOrgAccountsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetOrgAccounts>;
export function useQ(
  id: 'Q-0019-17',
  options: Parameters<typeof getOrgAccountsAccountIdOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetOrgAccountsAccountId>;
export function useQ(
  id: 'Q-0019-05',
  options: Parameters<typeof getOrgAccountsAccountIdActivationCodesOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetOrgAccountsAccountIdActivationCodes>;
export function useQ(
  id: 'Q-0019-16',
  options: Parameters<typeof getOrgTeamsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetOrgTeams>;
export function useQ(
  id: 'Q-0019-14',
  options: Parameters<typeof getOrgPolicyOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetOrgPolicy>;
export function useQ(
  id: 'Q-0019-08',
  options: Parameters<typeof getProjectsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjects>;
export function useQ(
  id: 'Q-0019-19',
  options: Parameters<typeof getProjectsProjectIdMembersOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdMembers>;
export function useQ(
  id: 'Q-0019-13',
  options: Parameters<typeof getOrgRolesOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetOrgRoles>;
export function useQ(
  id: 'Q-0019-04',
  options: Parameters<typeof getOrgRoleGrantsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetOrgRoleGrants>;
export function useQ(
  id: 'Q-0019-09',
  options: Parameters<typeof getAuditLogsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetAuditLogs>;
export function useQ(
  id: 'Q-0023-14',
  options: Parameters<typeof getRecordsRecordIdVersionsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetRecordsRecordIdVersions>;
export function useQ(
  id: 'Q-0023-04',
  options: Parameters<typeof getRecordsRecordIdVersionsCompareOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetRecordsRecordIdVersionsCompare>;
export function useQ(
  id: 'Q-0023-07',
  options: Parameters<typeof getProjectsProjectIdChangeRequestsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdChangeRequests>;
export function useQ(
  id: 'Q-0023-03',
  options: Parameters<typeof getChangeRequestsChangeRequestIdOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetChangeRequestsChangeRequestId>;
export function useQ(
  id: 'Q-0047-02',
  options: Parameters<typeof getProjectsProjectIdRecheckTargetsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdRecheckTargets>;
export function useQ(
  id: 'Q-0023-05',
  options: Parameters<typeof getRecordsRecordIdTraceLinksOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetRecordsRecordIdTraceLinks>;
export function useQ(
  id: 'Q-0023-06',
  options: Parameters<typeof getRecordsRecordIdStaleLinksOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetRecordsRecordIdStaleLinks>;
export function useQ(
  id: 'Q-0023-15',
  options: Parameters<typeof getRecordsRecordIdReferrersOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetRecordsRecordIdReferrers>;
export function useQ(
  id: 'Q-0047-01',
  options: Parameters<typeof getProjectsProjectIdTraceMatrixOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdTraceMatrix>;
export function useQ(
  id: 'Q-0023-11',
  options: Parameters<typeof getProjectsProjectIdBaselinesOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdBaselines>;
export function useQ(
  id: 'Q-0023-13',
  options: Parameters<typeof getProjectsProjectIdBaselinesPreviewOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdBaselinesPreview>;
export function useQ(
  id: 'Q-0023-12',
  options: Parameters<typeof getBaselinesBaselineIdOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetBaselinesBaselineId>;
export function useQ(
  id: 'Q-0046-01',
  options: Parameters<typeof getProjectsProjectIdDocumentsFormOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdDocumentsForm>;
export function useQ(
  id: 'Q-0046-02',
  options: Parameters<typeof getProjectsProjectIdDocumentsFormExportOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdDocumentsFormExport>;
export function useQ(
  id: 'Q-0023-10',
  options: Parameters<typeof getProjectsProjectIdRequirementAreasOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdRequirementAreas>;
export function useQ(
  id: 'Q-0023-08',
  options: Parameters<typeof getProjectsProjectIdRequirementsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdRequirements>;
export function useQ(
  id: 'Q-0051-01',
  options: Parameters<typeof getProjectsProjectIdCharterOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdCharter>;
export function useQ(
  id: 'Q-0051-02',
  options: Parameters<typeof getProjectsProjectIdStakeholdersOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdStakeholders>;
export function useQ(
  id: 'Q-0051-03',
  options: Parameters<typeof getProjectsProjectIdPersonasOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdPersonas>;
export function useQ(
  id: 'Q-0051-04',
  options: Parameters<typeof getProjectsProjectIdOriginalRequirementsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdOriginalRequirements>;
export function useQ(
  id: 'Q-0051-05',
  options: Parameters<typeof getProjectsProjectIdBusinessFlowsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdBusinessFlows>;
export function useQ(
  id: 'Q-0051-06',
  options: Parameters<typeof getProjectsProjectIdIssuesImprovementsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdIssuesImprovements>;
export function useQ(
  id: 'Q-0051-07',
  options: Parameters<typeof getProjectsProjectIdUseCasesOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdUseCases>;
export function useQ(
  id: 'Q-0048-05',
  options: Parameters<typeof getProjectsProjectIdDataDesignTablesOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdDataDesignTables>;
export function useQ(
  id: 'Q-0048-06',
  options: Parameters<typeof getRecordsRecordIdTableDetailOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetRecordsRecordIdTableDetail>;
export function useQ(
  id: 'Q-0048-22',
  options: Parameters<typeof getRecordsRecordIdDrawingModelOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetRecordsRecordIdDrawingModel>;
export function useQ(
  id: 'Q-0048-07',
  options: Parameters<typeof getProjectsProjectIdDataDesignErdOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdDataDesignErd>;
export function useQ(
  id: 'Q-0048-16',
  options: Parameters<typeof getRecordsRecordIdCapacityResultOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetRecordsRecordIdCapacityResult>;
export function useQ(
  id: 'Q-0048-09',
  options: Parameters<typeof getRecordsRecordIdMigrationGapsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetRecordsRecordIdMigrationGaps>;
export function useQ(
  id: 'Q-0048-20',
  options: Parameters<typeof getProjectsProjectIdDataDesignModelingPoliciesOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdDataDesignModelingPolicies>;
export function useQ(
  id: 'Q-0048-21',
  options: Parameters<typeof getProjectsProjectIdDataDesignIntegrityRulesOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdDataDesignIntegrityRules>;
export function useQ(
  id: 'Q-0017-01',
  options: Parameters<typeof getChangeRequestsChangeRequestIdImpactPreviewOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetChangeRequestsChangeRequestIdImpactPreview>;
export function useQ(
  id: 'Q-0040-04',
  options: Parameters<typeof getOpsServiceControlsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetOpsServiceControls>;
export function useQ(
  id: 'Q-0040-02',
  options: Parameters<typeof getOpsInvitationsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetOpsInvitations>;
export function useQ(
  id: 'Q-0040-01',
  options: Parameters<typeof getOpsReportsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetOpsReports>;
export function useQ(
  id: 'Q-0026-03',
  options: Parameters<typeof getProjectsProjectIdJudgmentItemsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdJudgmentItems>;
export function useQ(
  id: 'Q-0026-02',
  options: Parameters<typeof getProjectsProjectIdJudgmentFormOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdJudgmentForm>;
export function useQ(
  id: 'Q-0012-01',
  options: Parameters<typeof getProjectsProjectIdWorkItemsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdWorkItems>;
export function useQ(
  id: 'Q-0012-02',
  options: Parameters<typeof getRecordsRecordIdDependenciesOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetRecordsRecordIdDependencies>;
export function useQ(
  id: 'Q-0012-03',
  options: Parameters<typeof getProjectsProjectIdNextWorkOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdNextWork>;
export function useQ(
  id: 'Q-0012-04',
  options: Parameters<typeof getRecordsRecordIdWorkStatusOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetRecordsRecordIdWorkStatus>;
export function useQ(
  id: 'Q-0047-04',
  options: Parameters<typeof getProjectsProjectIdDashboardOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdDashboard>;
export function useQ(
  id: 'Q-0047-07',
  options: Parameters<typeof getMeWorkOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetMeWork>;
export function useQ(
  id: 'Q-0052-01',
  options: Parameters<typeof getProjectsProjectIdRisksOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdRisks>;
export function useQ(
  id: 'Q-0052-02',
  options: Parameters<typeof getProjectsProjectIdTechDebtsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdTechDebts>;
export function useQ(
  id: 'Q-0049-02',
  options: Parameters<typeof getProjectsProjectIdArchitectureViewsViewOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdArchitectureViewsView>;
export function useQ(
  id: 'Q-0049-03',
  options: Parameters<typeof getProjectsProjectIdArchitectureDriversOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdArchitectureDrivers>;
export function useQ(
  id: 'Q-0049-04',
  options: Parameters<typeof getProjectsProjectIdArchitectureStructureOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdArchitectureStructure>;
export function useQ(
  id: 'Q-0049-05',
  options: Parameters<typeof getProjectsProjectIdArchitectureStackOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdArchitectureStack>;
export function useQ(
  id: 'Q-0048-01',
  options: Parameters<typeof getProjectsProjectIdScreensOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdScreens>;
export function useQ(
  id: 'Q-0048-14',
  options: Parameters<typeof getProjectsProjectIdDetailedDesignSummaryOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdDetailedDesignSummary>;
export function useQ(
  id: 'Q-0048-24',
  options: Parameters<typeof getProjectsProjectIdDetailedDesignModulesModuleIdOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdDetailedDesignModulesModuleId>;
export function useQ(
  id: 'Q-0048-23',
  options: Parameters<typeof getProjectsProjectIdAuthzDesignsMatrixOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdAuthzDesignsMatrix>;
export function useQ(
  id: 'Q-0019-11',
  options: Parameters<typeof getProjectsProjectIdAgentConnectionsOptions>[0],
  settings?: QuerySettings,
): ReturnType<typeof useGetProjectsProjectIdAgentConnections>;
export function useQ(
  id: keyof typeof QUERY_HOOKS,
  options: unknown,
  settings?: QuerySettings,
): unknown {
  const useQueryHook = QUERY_HOOKS[id] as typeof useGetMe;
  return useQueryHook(options as Parameters<typeof getMeOptions>[0], settings);
}
export const QUERY_KEYS = {
  get_public_signup_gate: getPublicSignupGateQueryKey,
  get_public_legal_documents: getPublicLegalDocumentsQueryKey,
  get_me_accounts: getMeAccountsQueryKey,
  get_me: getMeQueryKey,
  get_me_security: getMeSecurityQueryKey,
  get_me_passkeys: getMePasskeysQueryKey,
  get_me_data: getMeDataQueryKey,
  get_org_accounts: getOrgAccountsQueryKey,
  get_org_accounts_account_id: getOrgAccountsAccountIdQueryKey,
  get_org_accounts_account_id_activation_codes: getOrgAccountsAccountIdActivationCodesQueryKey,
  get_org_teams: getOrgTeamsQueryKey,
  get_org_policy: getOrgPolicyQueryKey,
  get_projects: getProjectsQueryKey,
  get_projects_project_id_members: getProjectsProjectIdMembersQueryKey,
  get_org_roles: getOrgRolesQueryKey,
  get_org_role_grants: getOrgRoleGrantsQueryKey,
  get_audit_logs: getAuditLogsQueryKey,
  get_projects_project_id_records: getProjectsProjectIdRecordsQueryKey,
  get_records_record_id: getRecordsRecordIdQueryKey,
  get_records_record_id_versions: getRecordsRecordIdVersionsQueryKey,
  get_records_record_id_versions_compare: getRecordsRecordIdVersionsCompareQueryKey,
  get_approvals: getApprovalsQueryKey,
  get_projects_project_id_change_requests: getProjectsProjectIdChangeRequestsQueryKey,
  get_change_requests_change_request_id: getChangeRequestsChangeRequestIdQueryKey,
  get_projects_project_id_recheck_targets: getProjectsProjectIdRecheckTargetsQueryKey,
  get_records_record_id_trace_links: getRecordsRecordIdTraceLinksQueryKey,
  get_records_record_id_stale_links: getRecordsRecordIdStaleLinksQueryKey,
  get_records_record_id_referrers: getRecordsRecordIdReferrersQueryKey,
  get_projects_project_id_trace_matrix: getProjectsProjectIdTraceMatrixQueryKey,
  get_projects_project_id_baselines: getProjectsProjectIdBaselinesQueryKey,
  get_projects_project_id_baselines_preview: getProjectsProjectIdBaselinesPreviewQueryKey,
  get_baselines_baseline_id: getBaselinesBaselineIdQueryKey,
  get_projects_project_id_documents_form: getProjectsProjectIdDocumentsFormQueryKey,
  get_projects_project_id_documents_form_export: getProjectsProjectIdDocumentsFormExportQueryKey,
  get_projects_project_id_requirement_areas: getProjectsProjectIdRequirementAreasQueryKey,
  get_projects_project_id_requirements: getProjectsProjectIdRequirementsQueryKey,
  get_projects_project_id_charter: getProjectsProjectIdCharterQueryKey,
  get_projects_project_id_goals: getProjectsProjectIdGoalsQueryKey,
  get_records_record_id_measurements: getRecordsRecordIdMeasurementsQueryKey,
  get_projects_project_id_stakeholders: getProjectsProjectIdStakeholdersQueryKey,
  get_projects_project_id_personas: getProjectsProjectIdPersonasQueryKey,
  get_projects_project_id_original_requirements: getProjectsProjectIdOriginalRequirementsQueryKey,
  get_projects_project_id_business_flows: getProjectsProjectIdBusinessFlowsQueryKey,
  get_projects_project_id_issues_improvements: getProjectsProjectIdIssuesImprovementsQueryKey,
  get_projects_project_id_use_cases: getProjectsProjectIdUseCasesQueryKey,
  get_projects_project_id_data_design_tables: getProjectsProjectIdDataDesignTablesQueryKey,
  get_records_record_id_table_detail: getRecordsRecordIdTableDetailQueryKey,
  get_records_record_id_drawing_model: getRecordsRecordIdDrawingModelQueryKey,
  get_projects_project_id_data_design_erd: getProjectsProjectIdDataDesignErdQueryKey,
  get_records_record_id_capacity_result: getRecordsRecordIdCapacityResultQueryKey,
  get_records_record_id_migration_gaps: getRecordsRecordIdMigrationGapsQueryKey,
  get_projects_project_id_data_design_modeling_policies:
    getProjectsProjectIdDataDesignModelingPoliciesQueryKey,
  get_projects_project_id_data_design_integrity_rules:
    getProjectsProjectIdDataDesignIntegrityRulesQueryKey,
  get_records_record_id_assignment: getRecordsRecordIdAssignmentQueryKey,
  get_records_record_id_approval_requests: getRecordsRecordIdApprovalRequestsQueryKey,
  get_projects_project_id_approval_requests: getProjectsProjectIdApprovalRequestsQueryKey,
  get_change_requests_change_request_id_impact_preview:
    getChangeRequestsChangeRequestIdImpactPreviewQueryKey,
  get_ops_service_controls: getOpsServiceControlsQueryKey,
  get_ops_invitations: getOpsInvitationsQueryKey,
  get_ops_reports: getOpsReportsQueryKey,
  get_projects_project_id_decisions: getProjectsProjectIdDecisionsQueryKey,
  get_projects_project_id_judgment_items: getProjectsProjectIdJudgmentItemsQueryKey,
  get_projects_project_id_judgment_form: getProjectsProjectIdJudgmentFormQueryKey,
  get_projects_project_id_work_items: getProjectsProjectIdWorkItemsQueryKey,
  get_records_record_id_dependencies: getRecordsRecordIdDependenciesQueryKey,
  get_projects_project_id_next_work: getProjectsProjectIdNextWorkQueryKey,
  get_records_record_id_work_status: getRecordsRecordIdWorkStatusQueryKey,
  get_projects_project_id_dashboard: getProjectsProjectIdDashboardQueryKey,
  get_me_pending: getMePendingQueryKey,
  get_me_home_summary: getMeHomeSummaryQueryKey,
  get_me_work: getMeWorkQueryKey,
  get_projects_project_id_risks: getProjectsProjectIdRisksQueryKey,
  get_projects_project_id_tech_debts: getProjectsProjectIdTechDebtsQueryKey,
  get_projects_project_id_architecture_views_view:
    getProjectsProjectIdArchitectureViewsViewQueryKey,
  get_projects_project_id_architecture_drivers: getProjectsProjectIdArchitectureDriversQueryKey,
  get_projects_project_id_architecture_structure: getProjectsProjectIdArchitectureStructureQueryKey,
  get_projects_project_id_architecture_stack: getProjectsProjectIdArchitectureStackQueryKey,
  get_projects_project_id_screens: getProjectsProjectIdScreensQueryKey,
  get_projects_project_id_detailed_design_summary:
    getProjectsProjectIdDetailedDesignSummaryQueryKey,
  get_projects_project_id_detailed_design_modules_module_id:
    getProjectsProjectIdDetailedDesignModulesModuleIdQueryKey,
  get_projects_project_id_authz_designs_matrix: getProjectsProjectIdAuthzDesignsMatrixQueryKey,
  get_projects_project_id_interfaces_summary: getProjectsProjectIdInterfacesSummaryQueryKey,
  get_projects_project_id_interfaces: getProjectsProjectIdInterfacesQueryKey,
  get_projects_project_id_interfaces_queries: getProjectsProjectIdInterfacesQueriesQueryKey,
  get_projects_project_id_interfaces_error_codes: getProjectsProjectIdInterfacesErrorCodesQueryKey,
  get_records_record_id_interface: getRecordsRecordIdInterfaceQueryKey,
  get_records_record_id_interface_links: getRecordsRecordIdInterfaceLinksQueryKey,
  get_projects_project_id_agent_connections: getProjectsProjectIdAgentConnectionsQueryKey,
} as const;
