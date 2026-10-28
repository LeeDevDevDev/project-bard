import { Routes, UrlMatchResult, UrlSegment } from '@angular/router';
import { authGuard, guestGuard, onboardingGuard } from './core/auth/auth.guards';

function worldFolioMatcher(segments: UrlSegment[]): UrlMatchResult | null {
  if (segments.length === 0 || segments[0].path !== 'worlds') {
    return null;
  }

  // 1. Legacy / Permalink World Overview: /worlds/:worldId
  if (segments.length === 2) {
    return {
      consumed: segments,
      posParams: {
        worldId: segments[1],
      },
    };
  }

  // 1B. Legacy World Settings: /worlds/:worldId/settings
  if (segments.length === 3 && segments[2].path === 'settings') {
    return {
      consumed: segments,
      posParams: {
        worldId: segments[1],
        settingsMode: segments[2],
      },
    };
  }

  // 2. GitHub-style World Overview: /worlds/:ownerParam/:worldId
  if (segments.length === 3 && segments[1].path !== 'pages') {
    return {
      consumed: segments,
      posParams: {
        ownerParam: segments[1],
        worldId: segments[2],
      },
    };
  }

  // 2B. GitHub-style World Settings: /worlds/:ownerParam/:worldId/settings
  if (segments.length === 4 && segments[3].path === 'settings') {
    return {
      consumed: segments,
      posParams: {
        ownerParam: segments[1],
        worldId: segments[2],
        settingsMode: segments[3],
      },
    };
  }

  // 3. Legacy / Permalink Page View: /worlds/:worldId/pages/:pageId
  if (segments.length === 4 && segments[2].path === 'pages') {
    return {
      consumed: segments,
      posParams: {
        worldId: segments[1],
        pageId: segments[3],
      },
    };
  }

  // 4. GitHub-style Page View: /worlds/:ownerParam/:worldId/pages/:pageId
  if (segments.length === 5 && segments[3].path === 'pages') {
    return {
      consumed: segments,
      posParams: {
        ownerParam: segments[1],
        worldId: segments[2],
        pageId: segments[4],
      },
    };
  }

  return null;
}

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'dashboard',
  },
  {
    path: 'login',
    title: 'Bard',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login').then((m) => m.LoginComponent),
  },
  {
    path: 'onboarding',
    title: 'Bard',
    canActivate: [onboardingGuard],
    loadComponent: () =>
      import('./features/onboarding/onboarding').then((m) => m.OnboardingComponent),
  },
  {
    path: 'dashboard',
    title: 'Bard',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/dashboard').then((m) => m.DashboardComponent),
  },
  {
    path: 'notifications',
    title: 'Bard',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/notifications/notifications').then((m) => m.NotificationsComponent),
  },
  {
    matcher: worldFolioMatcher,
    title: 'Bard',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/worlds/world-detail').then((m) => m.WorldDetailComponent),
  },
  {
    path: 'users/:username',
    title: 'Bard',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/profile/user-profile').then((m) => m.UserProfileComponent),
  },
  {
    path: 'profile',
    title: 'Bard',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/profile/profile-settings').then((m) => m.ProfileSettingsComponent),
  },
  {
    path: 'invite/:token',
    title: 'Bard',
    loadComponent: () =>
      import('./features/worlds/world-invite').then((m) => m.WorldInviteComponent),
  },
  {
    path: '**',
    redirectTo: 'dashboard',
  },
];
