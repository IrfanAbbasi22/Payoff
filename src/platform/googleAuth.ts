import Constants, { ExecutionEnvironment } from 'expo-constants';

import { DRIVE_SCOPE } from '../sync/drive';

type GoogleSignInModule = typeof import('@react-native-google-signin/google-signin');

/**
 * Phone build: native Google Sign-In (needs a development/preview build, not
 * Expo Go). The OAuth client IDs come from the Google Cloud project; see
 * docs/sync-setup.md.
 */
const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
// Expo Go has no Google Sign-In native module; importing it there would crash the app.
const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
let mod: GoogleSignInModule | null = null;

export function googleSyncAvailable(): boolean {
  return !!webClientId && !inExpoGo;
}

function configure(): GoogleSignInModule {
  if (!mod) {
    // Loaded lazily so the module is only touched in builds that include it.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require('@react-native-google-signin/google-signin') as GoogleSignInModule;
    mod.GoogleSignin.configure({ scopes: [DRIVE_SCOPE, 'email'], webClientId, iosClientId });
  }
  return mod;
}

/** Access token for Drive. `interactive` shows the Google account picker when needed. */
export async function getAccessToken(interactive: boolean): Promise<string | null> {
  if (!googleSyncAvailable()) return null;
  const { GoogleSignin, isErrorWithCode, statusCodes } = configure();
  try {
    const silent = await GoogleSignin.signInSilently();
    if (silent.type !== 'success') {
      if (!interactive) return null;
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const res = await GoogleSignin.signIn();
      if (res.type !== 'success') return null;
    }
    const granted = GoogleSignin.getCurrentUser()?.scopes ?? [];
    if (!granted.includes(DRIVE_SCOPE)) {
      if (!interactive) return null;
      const added = await GoogleSignin.addScopes({ scopes: [DRIVE_SCOPE] });
      if (!added) return null;
    }
    return (await GoogleSignin.getTokens()).accessToken;
  } catch (e) {
    if (isErrorWithCode(e) && (e.code === statusCodes.SIGN_IN_REQUIRED || e.code === statusCodes.IN_PROGRESS)) return null;
    throw e;
  }
}

/** Drop a token Drive rejected so the next call fetches a fresh one. */
export async function invalidateToken(token: string): Promise<void> {
  if (!googleSyncAvailable()) return;
  await configure().GoogleSignin.clearCachedAccessToken(token).catch(() => undefined);
}

export async function signOutGoogle(): Promise<void> {
  if (!googleSyncAvailable()) return;
  await configure().GoogleSignin.signOut().catch(() => undefined);
}
