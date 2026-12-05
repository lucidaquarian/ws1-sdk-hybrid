import { WebPlugin } from '@capacitor/core';

import { WS1ErrorCode } from './definitions';
import type { WS1BooleanResult, WS1SdkPlugin, WS1StringResult } from './definitions';
import { WS1Error } from './errors';

/** Browser fallback: the Workspace ONE SDK only exists on Android and iOS. */
export class WS1SdkWeb extends WebPlugin implements Omit<WS1SdkPlugin, 'addListener' | 'removeAllListeners'> {
  private fail(): never {
    throw new WS1Error(WS1ErrorCode.Unavailable, 'The Workspace ONE SDK is not available on the web.');
  }

  async initialize(): Promise<void> {
    this.fail();
  }
  async getGroupId(): Promise<WS1StringResult> {
    this.fail();
  }
  async getUsername(): Promise<WS1StringResult> {
    this.fail();
  }
  async getServerName(): Promise<WS1StringResult> {
    this.fail();
  }
  async allowCopyPaste(): Promise<WS1BooleanResult> {
    this.fail();
  }
  async allowOffline(): Promise<WS1BooleanResult> {
    this.fail();
  }
  async restrictDocumentToApps(): Promise<WS1BooleanResult> {
    this.fail();
  }
  async getAllowedApplications(): Promise<{ applications: string[] }> {
    this.fail();
  }
  async getCustomSettings(): Promise<WS1StringResult> {
    this.fail();
  }
  async isCompromised(): Promise<WS1BooleanResult> {
    this.fail();
  }
  async isCompliant(): Promise<WS1BooleanResult> {
    this.fail();
  }
  async isEnrolled(): Promise<WS1BooleanResult> {
    this.fail();
  }
  async registerPushToken(_options: { token: string }): Promise<void> {
    this.fail();
  }
  async openFile(_options: { path: string }): Promise<void> {
    this.fail();
  }
  async loadURL(_options: { url: string }): Promise<void> {
    this.fail();
  }
  async encrypt(_options: { data: string }): Promise<{ value: string }> {
    this.fail();
  }
  async decrypt(_options: { data: string }): Promise<{ value: string }> {
    this.fail();
  }
  async logout(): Promise<void> {
    this.fail();
  }
  async changePasscode(): Promise<void> {
    this.fail();
  }
  async lockSession(): Promise<void> {
    this.fail();
  }
}
