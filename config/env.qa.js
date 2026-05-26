// seyo Load Test — QA Environment Config
//
// All monolith routes (tags, inspection, workflow, reports, upload, checklist,
// schedule, dashboard, etc.) point to qa-monolith.seyo.ai.
// Auth/user endpoints point to qa-backup-api.seyo.ai (your LOGIN_API_URL).
// AI endpoints point to qa-ai.seyo.ai.

export const BASE_URL     = __ENV.BASE_URL     || 'https://qa-monolith.seyo.ai';
export const SAAS_URL     = __ENV.SAAS_URL     || 'https://qa-backup-api.seyo.ai';
export const AI_URL       = __ENV.AI_URL       || 'https://qa-ai.seyo.ai';
export const SCHEDULE_URL = __ENV.SCHEDULE_URL || 'https://qa-monolith.seyo.ai';
export const ENV_NAME     = __ENV.ENV_NAME     || 'qa';

// Tenant id is taken from JWT by default. Override with env when needed.
export const TENANT_ID    = __ENV.TENANT_ID    || '';

export const DEFAULT_HEADERS = {
  'Content-Type': 'application/json',
  'Accept': 'application/json',
};

export const ENDPOINTS = {
  // SaaS (auth)
  signup:           '/api/seyo-user/signup',
  login:            '/login',
  getMe:            '/api/seyo-user/get-me',
  refresh:          '/api/seyo-user/refresh',
  tenant:           '/api/seyo/tenant',

  // Monolith — health & smoke
  root:             '/',
  health:           '/health',
  tagsVersion:      '/api/v1/tags/version',
  inspectionVersion:'/api/v1/inspection/version',
  workflowVersion:  '/api/v1/workflow/version',
  reportsVersion:   '/api/v1/reports/version',
  uploadVersion:    '/api/v1/upload/version',

  // Monolith — list reads (the safe high-RPS surface)
  tagsList:           '/api/v1/tags',
  checklistList:      '/api/v1/checklist',
  inspectionList:     '/api/v1/inspection',
  taskList:           '/api/v1/tasks',
  workflowList:       '/api/v1/workflow',
  workflowV2List:     '/api/v2/workflow',
  scheduleList:       '/api/v1/schedule',
  calendarList:       '/api/v1/calendar',
  recurringList:      '/api/v1/recurring-schedule',
  responseTypeList:   '/api/v1/responseType',
  responseValueList:  '/api/v1/responseValue',
  taskStatusList:     '/api/v1/taskStatus',
  inspectionStatusList:'/api/v1/inspectionStatus',
  workflowStatusList: '/api/v1/workflowStatus',
  activityStatusList: '/api/v1/workflowActivityStatus',
  roleList:           '/api/v1/role',
  organizationList:   '/api/v1/organizations',

  // Monolith — analytics
  analyticsData:      '/api/v1/data',
  dashboardList:      '/api/v1/dashboard',
  visualizationList:  '/api/v1/visualization',

  // Monolith — reports
  reportsDashboard:   '/api/v1/reports/get-dashboard-data',

  // AI
  aiChecklist:        '/api/v1/ai/checklists/generate',
  aiSummary:          '/api/v1/ai/responses/summarize',
};

export const SERVICE_MAP = {
  // SaaS-hosted (qa-backup-api)
  signup:           SAAS_URL,
  login:            SAAS_URL,
  getMe:            SAAS_URL,
  refresh:          SAAS_URL,
  tenant:           SAAS_URL,

  // Monolith (qa-monolith)
  root:             BASE_URL,
  health:           BASE_URL,
  tagsVersion:      BASE_URL,
  inspectionVersion:BASE_URL,
  workflowVersion:  BASE_URL,
  reportsVersion:   BASE_URL,
  uploadVersion:    BASE_URL,
  tagsList:         BASE_URL,
  checklistList:    BASE_URL,
  inspectionList:   BASE_URL,
  taskList:         BASE_URL,
  workflowList:     BASE_URL,
  workflowV2List:   BASE_URL,
  scheduleList:     BASE_URL,
  calendarList:     BASE_URL,
  recurringList:    BASE_URL,
  responseTypeList: BASE_URL,
  responseValueList:BASE_URL,
  taskStatusList:   BASE_URL,
  inspectionStatusList: BASE_URL,
  workflowStatusList:   BASE_URL,
  activityStatusList:   BASE_URL,
  roleList:         BASE_URL,
  organizationList: BASE_URL,
  analyticsData:    BASE_URL,
  dashboardList:    BASE_URL,
  visualizationList:BASE_URL,
  reportsDashboard: BASE_URL,

  // AI (qa-ai)
  aiChecklist:      AI_URL,
  aiSummary:        AI_URL,
};