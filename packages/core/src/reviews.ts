export const REVIEW_BUCKET = "review-media";
export const REVIEW_PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const REVIEW_VIDEO_MAX_BYTES = 5 * 1024 * 1024;
export const REVIEW_PHOTO_LIMIT = 2;
export const REVIEW_LINK_DAYS = 30;

export type ReviewRequest = {
  id: string;
  payment_intent_id: string;
  order_id: string;
  token: string;
  due_at: string;
  status: "pending" | "sending" | "sent" | "failed" | "skipped";
  attempts: number;
  first_attempt_at: string | null;
  lease_until: string | null;
  sent_at: string | null;
  recipient_key: string | null;
  last_error: string | null;
};

export type BookReview = {
  id: string;
  order_id: string;
  story_id: string;
  rating: number;
  display_name: string;
  body: string;
  photo_paths: string[];
  video_path: string | null;
  media_consent: boolean;
  family_media_path: string | null;
  family_media_consent_at: string | null;
  show_family_media: boolean;
  status: "pending" | "published" | "hidden";
  show_media: boolean;
  featured: boolean;
  created_at: string;
};

export type ReviewTables = {
  review_requests: { Row: ReviewRequest; Insert: never; Update: Partial<ReviewRequest>; Relationships: [] };
  book_reviews: { Row: BookReview; Insert: never; Update: Pick<Partial<BookReview>, "status" | "show_media" | "show_family_media" | "featured">; Relationships: [] };
  review_test_recipients: {
    Row: { order_id: string; expires_at: string };
    Insert: never;
    Update: never;
    Relationships: [];
  };
  review_suppressions: {
    Row: { recipient_key: string; created_at: string };
    Insert: { recipient_key: string };
    Update: never;
    Relationships: [];
  };
};

export type ReviewFunctions = {
  reserve_manual_review_request: {
    Args: { p_order_id: string; p_use_test_inbox: boolean };
    Returns: { id: string; token: string }[];
  };
  claim_review_request: { Args: Record<string, never>; Returns: ReviewRequest[] };
  confirm_review_delivery: { Args: { p_order_id: string }; Returns: boolean };
  submit_verified_book_review_with_testimonial: {
    Args: {
      p_token: string; p_order_id: string; p_rating: number; p_display_name: string; p_body: string;
      p_photo_paths: string[]; p_video_path: string | null; p_media_consent: boolean;
      p_family_media_path: string | null; p_family_consent: boolean;
    };
    Returns: boolean;
  };
};

export function isReviewLinkOpen(sentAt: string | null, now = Date.now()) {
  const sent = sentAt ? Date.parse(sentAt) : NaN;
  return sent <= now && now - sent <= REVIEW_LINK_DAYS * 86_400_000;
}
