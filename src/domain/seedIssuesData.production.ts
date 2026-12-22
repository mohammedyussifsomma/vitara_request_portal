/** Production stand-in for seedIssuesData.ts. See seedData.production.ts. */
import type {
  IssuesAnalysisReport,
  IssuesEnvironment,
  TreeSytNetworkError,
  TreeSytUserReport,
} from './types';

export const SEED_USER_ERROR_REPORTS: TreeSytUserReport[] = [];
export const SEED_NETWORK_ERROR_REPORTS: TreeSytNetworkError[] = [];

export function buildSandboxIssuesReport(
  _env: IssuesEnvironment,
  _days: number
): IssuesAnalysisReport {
  throw new Error('Sample field issues are only available in Staging.');
}
