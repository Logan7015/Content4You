import type { TikTokCreatorInfo, TikTokPostOptions, TikTokPrivacyLevel } from "@c4y/shared";

export const PRIVACY_LABEL: Record<TikTokPrivacyLevel, string> = {
  PUBLIC_TO_EVERYONE: "Everyone",
  MUTUAL_FOLLOW_FRIENDS: "Friends",
  FOLLOWER_OF_CREATOR: "Followers",
  SELF_ONLY: "Only me",
};

/** What the user has picked on the TikTok part of the posting screen. Nothing is preselected, per TikTok's rules. */
export interface TikTokDraft {
  privacyLevel: TikTokPrivacyLevel | null;
  allowComments: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  /** "Disclose commercial content" switch. When on, at least one of the two below must be picked. */
  commercial: boolean;
  isYourBrand: boolean;
  isBrandedContent: boolean;
}

export const EMPTY_TIKTOK_DRAFT: TikTokDraft = {
  privacyLevel: null,
  allowComments: false,
  allowDuet: false,
  allowStitch: false,
  commercial: false,
  isYourBrand: false,
  isBrandedContent: false,
};

/** Why this draft can't be posted yet, or null if it's fine. */
export function tiktokProblem(draft: TikTokDraft, info: TikTokCreatorInfo | null, clipLengthSec: number): string | null {
  if (!info) return "We're still checking this TikTok account's settings.";
  if (info.maxVideoPostDurationSec != null && clipLengthSec > info.maxVideoPostDurationSec)
    return `This clip is too long for this TikTok account (max ${Math.floor(info.maxVideoPostDurationSec)} seconds). Trim it first.`;
  if (!draft.privacyLevel) return "Choose who can see this TikTok post.";
  if (!info.privacyLevelOptions.includes(draft.privacyLevel)) return "That privacy option isn't available for this account.";
  if (draft.commercial && !draft.isYourBrand && !draft.isBrandedContent)
    return "You turned on commercial content. Choose “Your brand”, “Branded content” or both.";
  if (draft.commercial && draft.isBrandedContent && draft.privacyLevel === "SELF_ONLY")
    return "Branded content can't be private. Choose a different privacy option.";
  return null;
}

/** The options to send with schedulePost. Call only when tiktokProblem() is null. */
export function toTikTokOptions(draft: TikTokDraft, info: TikTokCreatorInfo): TikTokPostOptions {
  return {
    privacyLevel: draft.privacyLevel!,
    allowComments: draft.allowComments && !info.commentDisabled,
    allowDuet: draft.allowDuet && !info.duetDisabled,
    allowStitch: draft.allowStitch && !info.stitchDisabled,
    isYourBrand: draft.commercial && draft.isYourBrand,
    isBrandedContent: draft.commercial && draft.isBrandedContent,
  };
}

/** The label TikTok will put on the post, if any. */
export function commercialLabel(draft: TikTokDraft): string | null {
  if (!draft.commercial) return null;
  if (draft.isBrandedContent) return "Paid partnership";
  if (draft.isYourBrand) return "Promotional content";
  return null;
}
