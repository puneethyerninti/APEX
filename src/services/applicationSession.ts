import { useAppStore } from '@/store/useAppStore';

let generation = 0;
export const sessionGeneration = () => generation;
export function clearApplicationSession() {
  generation++;
  try { localStorage.removeItem('apex_token'); } catch { /* Unavailable storage must not retain authenticated UI. */ }
  useAppStore.getState().setUser(null);
  useAppStore.getState().setWalletBalance(0);
}

export function syncUserProfile(profile: any) {
  if (!profile?._id || typeof profile.name !== 'string') return;
  useAppStore.getState().setUser({
    _id: profile._id,
    uid: profile._id,
    phone: profile.phone,
    name: profile.name,
    email: profile.email,
    role: profile.role,
    profilePicture: profile.profilePicture,
    isPremium: profile.isPremium,
    apexPlan: profile.apexPlan,
    apexPlanExpiresAt: profile.apexPlanExpiresAt,
    portfolioInvested: profile.portfolioInvested,
    portfolioReturns: profile.portfolioReturns,
  });
  useAppStore.getState().setWalletBalance(profile.walletBalance || 0);
}

export function applyApplicationSession(data: any) {
  if (typeof data?.token !== 'string' || !data?.user?._id || typeof data.user.name !== 'string') throw new Error('Invalid sign-in response.');
  localStorage.setItem('apex_token', data.token);
  syncUserProfile(data.user);
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event('apex-session-updated'));
  }
}
