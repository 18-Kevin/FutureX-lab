import dotenv from 'dotenv';
import * as jsonStore from './jsonStore.mjs';

dotenv.config();

let store = jsonStore;

export function toPublicUser(user) {
  return jsonStore.toPublicUser(user);
}

export function newAnalysisId() {
  return store.newAnalysisId();
}

export async function connectDB() {
  const driver = String(process.env.DB_DRIVER || '').toLowerCase();
  const usePostgres = driver === 'postgres' || (driver !== 'json' && Boolean(process.env.DATABASE_URL));

  if (usePostgres) {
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
export const setUserVerified = (...args) => store.setUserVerified(...args);
export const recordLogin = (...args) => store.recordLogin(...args);
export const recordChat = (...args) => store.recordChat(...args);
export const deleteUser = (...args) => store.deleteUser(...args);

export const findVerificationToken = (...args) => store.findVerificationToken(...args);
export const createVerificationToken = (...args) => store.createVerificationToken(...args);
export const deleteVerificationToken = (...args) => store.deleteVerificationToken(...args);
export const deleteVerificationTokensForUser = (...args) =>
  store.deleteVerificationTokensForUser(...args);

export const findResetToken = (...args) => store.findResetToken(...args);
export const createResetToken = (...args) => store.createResetToken(...args);
export const deleteResetToken = (...args) => store.deleteResetToken(...args);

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

export const pruneRetention = (...args) => store.pruneRetention(...args);
