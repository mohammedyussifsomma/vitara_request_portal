import { describe, expect, it } from 'vitest';
import { parseCsvRows } from '../excelUtils';
import { getStatusExplanation } from '../explanations';
import {
  detectBrowserLocale,
  formatPortalDate,
  PORTAL_LOCALES,
  translateStatus,
} from '../i18n';
import { buildIssuesAnalysis } from '../issuesAnalysis';
import { REQUEST_STATUSES } from '../types';

describe('West African & International French i18n + Audit Regressions', () => {
  it('defines English, International French, and all 8 West African French locales', () => {
    const codes = PORTAL_LOCALES.map((l) => l.code);
    expect(codes).toEqual([
      'en',
      'fr',
      'fr-BJ',
      'fr-BF',
      'fr-CI',
      'fr-GN',
      'fr-ML',
      'fr-NE',
      'fr-SN',
      'fr-TG',
    ]);
  });

  it('detects West African country French locales and falls back properly', () => {
    expect(detectBrowserLocale(['fr-BJ'])).toBe('fr-BJ');
    expect(detectBrowserLocale(['fr-BF'])).toBe('fr-BF');
    expect(detectBrowserLocale(['fr-CI'])).toBe('fr-CI');
    expect(detectBrowserLocale(['fr-GN'])).toBe('fr-GN');
    expect(detectBrowserLocale(['fr-ML'])).toBe('fr-ML');
    expect(detectBrowserLocale(['fr-NE'])).toBe('fr-NE');
    expect(detectBrowserLocale(['fr-SN'])).toBe('fr-SN');
    expect(detectBrowserLocale(['fr-TG'])).toBe('fr-TG');
    expect(detectBrowserLocale(['fr-CA'])).toBe('fr');
    expect(detectBrowserLocale(['en-US'])).toBe('en');
  });

  it('provides French status translations and hover explanations for every lifecycle status', () => {
    for (const status of REQUEST_STATUSES) {
      const frLabel = translateStatus(status, 'fr');
      const frExp = getStatusExplanation(status, 'fr');
      expect(frLabel.length).toBeGreaterThan(2);
      expect(frExp.title).toBe(frLabel);
      expect(frExp.body.length).toBeGreaterThan(15);
    }
    expect(formatPortalDate('2026-12-21T12:00:00Z', 'fr-CI')).toContain('2026');
  });

  it('parses RFC-4180 CSV rows preserving commas and escaped quotes inside quoted cells', () => {
    const csv = [
      'Title,Problem,Team,Requester,Priority',
      '"Bag tracking, QR & weight","Officers need ""offline"" alerts, even in rural warehouses",Logistics,Michael,P1',
    ].join('\n');

    const rows = parseCsvRows(csv);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual([
      'Bag tracking, QR & weight',
      'Officers need "offline" alerts, even in rural warehouses',
      'Logistics',
      'Michael',
      'P1',
    ]);
  });

  it('counts only HTTP 401 and 403 as sign-in errors (not 400, 404, or 422)', () => {
    const report = buildIssuesAnalysis({
      env: 'default',
      days: 30,
      sourceMode: 'sandbox',
      collectionsRead: {
        userReports: 'user_error_reports',
        networkErrors: 'network_errors',
        storageBucket: 'treesyt-3bac7.appspot.com',
      },
      userReports: [],
      networkErrors: [
        {
          id: 'n1',
          errorCode: 400,
          method: 'POST',
          endpoint: '/api/v1/pre',
          normalizedEndpoint: '/api/v1/pre',
          responseMessage: 'Bad request',
          userId: 'u1',
          userName: 'User 1',
          organisationName: 'Org 1',
          platform: 'android',
          model: 'Pixel',
          osVersion: '14',
          status: 'pending' as const,
          isArchived: false,
          downloadUrl: null,
          agentName: null,
          timestamp: '2026-12-20T10:00:00Z',
        },
        {
          id: 'n2',
          errorCode: 404,
          method: 'GET',
          endpoint: '/api/v1/item',
          normalizedEndpoint: '/api/v1/item',
          responseMessage: 'Not found',
          userId: 'u1',
          userName: 'User 1',
          organisationName: 'Org 1',
          platform: 'android',
          model: 'Pixel',
          osVersion: '14',
          status: 'pending' as const,
          isArchived: false,
          downloadUrl: null,
          agentName: null,
          timestamp: '2026-12-20T10:05:00Z',
        },
        {
          id: 'n3',
          errorCode: 401,
          method: 'POST',
          endpoint: '/api/v1/auth/login',
          normalizedEndpoint: '/api/v1/auth/login',
          responseMessage: 'Unauthorized',
          userId: 'u2',
          userName: 'User 2',
          organisationName: 'Org 1',
          platform: 'android',
          model: 'Pixel',
          osVersion: '14',
          status: 'pending' as const,
          isArchived: false,
          downloadUrl: null,
          agentName: null,
          timestamp: '2026-12-20T10:10:00Z',
        },
        {
          id: 'n4',
          errorCode: 403,
          method: 'GET',
          endpoint: '/api/v1/admin',
          normalizedEndpoint: '/api/v1/admin',
          responseMessage: 'Forbidden',
          userId: 'u3',
          userName: 'User 3',
          organisationName: 'Org 1',
          platform: 'android',
          model: 'Pixel',
          osVersion: '14',
          status: 'pending' as const,
          isArchived: false,
          downloadUrl: null,
          agentName: null,
          timestamp: '2026-12-20T10:15:00Z',
        },
      ],
    });

    expect(report.kpis.totalNetworkErrors).toBe(4);
    expect(report.kpis.authFailures4xx).toBe(2);
  });
});
