import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthStore } from './auth.store';

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  await auth.ensureInitialized();

  if (auth.isAuthenticated()) {
    return router.createUrlTree([auth.needsOnboarding() ? '/onboarding' : '/dashboard']);
  }
  return true;
};

export const onboardingGuard: CanActivateFn = async () => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  await auth.ensureInitialized();

  if (!auth.isAuthenticated()) {
    return router.createUrlTree(['/login']);
  }
  if (!auth.needsOnboarding()) {
    return router.createUrlTree(['/dashboard']);
  }
  return true;
};

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  await auth.ensureInitialized();

  if (!auth.isAuthenticated()) {
    return router.createUrlTree(['/login']);
  }
  if (auth.needsOnboarding()) {
    return router.createUrlTree(['/onboarding']);
  }
  return true;
};
