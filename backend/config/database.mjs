import dotenv from 'dotenv';
import * as jsonStore from './jsonStore.mjs';
import { RESET_TOKENS, VERIFICATION_TOKENS } from './accountEmailToken.mjs';

dotenv.config();

let store = jsonStore;

export function toPublicUser(user) {
  return jsonStore.toPublicUser(user);
}

export function newAnalysisId() {
  return store.newAnalysisId();
}

export function configuredStorageDriver(env = process.env) {
  const driver = env.DB_DRIVER?.trim().toLowerCase();
  if (driver && !['json', 'postgres'].includes(driver)) {
    throw new Error('DB_DRIVER must be json or postgres.');
  }
  return driver || (env.DATABASE_URL ? 'postgres' : 'json');
}

export async function connectDB() {
  if (configuredStorageDriver() === 'postgres') {
    if (!process.env.DATABASE_URL) {
      throw new Error('DB_DRIVER=postgres requires DATABASE_URL.');
    }
    store = await import('./postgresStore.mjs');
  } else {
    store = jsonStore;
  }

  await store.connectDB();
}

export async function disconnectDB() {
  await store.disconnectDB();
  store = jsonStore;
}

export function storageDriver() {
  return store === jsonStore ? 'json' : 'postgres';
}

export const healthCheck = (...args) => store.healthCheck(...args);

export const findUserByEmail = (...args) => store.findUserByEmail(...args);
export const createUser = (...args) => store.createUser(...args);
export const findUserById = (...args) => store.findUserById(...args);
export const updateUser = (...args) => store.updateUser(...args);
export const recordLogin = (...args) => store.recordLogin(...args);
export const deleteUser = (...args) => store.deleteUser(...args);

export const createAccountToken = (...args) => store.createAccountToken(...args);
export const finishAccountTokenDelivery = (...args) => store.finishAccountTokenDelivery(...args);
export const findResetToken = (...args) => store.findResetToken(...args);
export const verifyAccountEmail = (token) => store.applyAccountToken(VERIFICATION_TOKENS, token, { isVerified: true });
export const resetAccountPassword = (token, passwordHash) => store.applyAccountToken(RESET_TOKENS, token, { passwordHash });

export const createAnalysis = (...args) => store.createAnalysis(...args);
export const listAnalyses = (...args) => store.listAnalyses(...args);
export const getAnalysis = (...args) => store.getAnalysis(...args);
export const getAllAnalyses = (...args) => store.getAllAnalyses(...args);
export const deleteAnalysis = (...args) => store.deleteAnalysis(...args);
export const clearAnalyses = (...args) => store.clearAnalyses(...args);
export const analysisStats = (...args) => store.analysisStats(...args);

export const recordActivity = (...args) => store.recordActivity(...args);
export const listActivity = (...args) => store.listActivity(...args);
export const getAllActivity = (...args) => store.getAllActivity(...args);

export const getConsent = (...args) => store.getConsent(...args);
export const saveConsent = (...args) => store.saveConsent(...args);

export const recordEvent = (...args) => store.recordEvent(...args);
export const listEvents = (...args) => store.listEvents(...args);

export const createFeedback = (...args) => store.createFeedback(...args);
export const listFeedback = (...args) => store.listFeedback(...args);
export const updateFeedback = (...args) => store.updateFeedback(...args);
export const updateFeedbackStatus = (...args) => store.updateFeedbackStatus(...args);

export const createExtensionToken = (...args) => store.createExtensionToken(...args);
export const findExtensionTokenByHash = (...args) => store.findExtensionTokenByHash(...args);
export const touchExtensionToken = (...args) => store.touchExtensionToken(...args);
export const listExtensionTokens = (...args) => store.listExtensionTokens(...args);
export const revokeExtensionToken = (...args) => store.revokeExtensionToken(...args);

export const recordAdminAudit = (...args) => store.recordAdminAudit(...args);
export const listAdminAudit = (...args) => store.listAdminAudit(...args);
export const recordSecurityEvent = (...args) => store.recordSecurityEvent(...args);
export const notificationExists = (...args) => store.notificationExists(...args);
export const markNotification = (...args) => store.markNotification(...args);

export const listUsers = (...args) => store.listUsers(...args);
export const getAllUsers = (...args) => store.getAllUsers(...args);
export const getAllAnalysesAdmin = (...args) => store.getAllAnalysesAdmin(...args);
export const getAllFeedback = (...args) => store.getAllFeedback(...args);
export const getAllEvents = (...args) => store.getAllEvents(...args);
export const getAllExtensionTokens = (...args) => store.getAllExtensionTokens(...args);
export const getAllSecurityEvents = (...args) => store.getAllSecurityEvents(...args);
export const getAllNotifications = (...args) => store.getAllNotifications(...args);

export const pruneRetention = (...args) => store.pruneRetention(...args);
