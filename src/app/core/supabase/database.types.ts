import { InfoboxSection } from '../../features/worlds/world.store';

export interface WorldOwnerSummary {
  username: string;
  display_name: string;
  avatar_url: string | null;
}

export interface ProfileRow {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  is_onboarded: boolean;
  is_private: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface WorldRow {
  id: string;
  owner_id: string;
  name: string;
  slug?: string;
  tagline: string;
  system: string;
  overview: string;
  is_public: boolean;
  allow_member_page_creation?: boolean;
  member_ids?: string[];
  trusted_member_ids?: string[];
  created_at: string;
  updated_at: string;
}

export interface WorldDirectoryViewRow extends WorldRow {
  invite_token?: string | null;
  owner?: WorldOwnerSummary | null;
}

export interface WorldPageSummaryRow {
  id: string;
  world_id: string;
  creator_id: string;
  title: string;
  slug?: string;
  subtitle: string;
  category: string;
  tags: string[];
  is_private: boolean;
  is_draft?: boolean;
  trusted_user_ids: string[];
  editor_user_ids: string[];
  allow_all_members_edit: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorldPageRow extends WorldPageSummaryRow {
  content: string;
  infobox?: InfoboxSection[];
}

export interface WorldPageSecretRow {
  id: string;
  page_id: string;
  world_id: string;
  creator_id: string;
  heading: string;
  content: string;
  trusted_user_ids: string[];
  created_at: string;
}

export interface WorldMemberInviteRow {
  id: string;
  world_id: string;
  invited_user_id: string;
  invited_by?: string;
  role: 'member' | 'trusted' | string;
  created_at: string;
}

export interface InvitePreviewRpcRow {
  world_id: string;
  world_name: string;
  world_slug: string;
  tagline: string;
  system: string;
  is_public: boolean;
  owner_id: string;
  owner_username: string;
  owner_display_name: string;
  owner_avatar_url: string | null;
  member_count: number | string;
  is_already_member: boolean;
}

export interface AcceptWorldInviteRpcRow {
  world_id: string;
  world_name: string;
  world_slug: string;
  owner_username: string;
}

export interface DirectWorldInviteRpcRow {
  invite_id: string;
  world_id: string;
  world_name: string;
  world_slug: string;
  tagline: string;
  system: string;
  is_public: boolean;
  role: string;
  created_at: string;
  owner_id: string;
  owner_username: string;
  owner_display_name: string;
  owner_avatar_url: string | null;
}

export interface RespondToWorldInviteRpcRow {
  world_id: string;
  world_name: string;
  world_slug: string;
  owner_username: string;
  role: string;
}

export interface CategoryCountRpcRow {
  category: string;
  page_count: number | string;
}
