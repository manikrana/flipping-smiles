export const GELATO_BOOK_PRODUCT_UID = "photobooks-hardcover_pf_200x200-mm-8x8-inch_pt_170-gsm-65lb-coated-silk_cl_4-4_ccl_4-4_bt_glued-left_ct_matt-lamination_prt_1-0_cpt_130-gsm-65-lb-cover-coated-silk_ver";
const COVER_FACE_COUNT = 4;
export const GELATO_MIN_PAGES = 28;
export const GELATO_MAX_PAGES = 200 - COVER_FACE_COUNT;

export function paddedGelatoInnerPageCount(contentPageCount: number): number {
  return Math.max(GELATO_MIN_PAGES, Math.ceil(contentPageCount / 2) * 2);
}

export function isGelatoInnerPageCountSupported(innerPageCount: number): boolean {
  return innerPageCount >= GELATO_MIN_PAGES && innerPageCount <= GELATO_MAX_PAGES && innerPageCount % 2 === 0;
}

type BookPaginationInput = {
  layoutType: string | null;
  storyPageCount: number;
  hasEndPage: boolean;
};

export function getGelatoBookPagination(params: BookPaginationInput) {
  const pagesPerScene = !params.layoutType || params.layoutType === "overlay_bottom" ? 1 : 2;
  // Brand, dedication, title, story pages and the optional end page.
  const contentPages = 3 + params.storyPageCount * pagesPerScene + Number(params.hasEndPage);
  const innerPageCount = paddedGelatoInnerPageCount(contentPages);
  return {
    innerPageCount,
    blankPageCount: innerPageCount - contentPages,
    orderPageCount: isGelatoInnerPageCountSupported(innerPageCount) ? gelatoOrderPageCount(innerPageCount) : null,
  };
}

export function estimateInnerPageCount(params: BookPaginationInput): number {
  return getGelatoBookPagination(params).innerPageCount;
}

export function gelatoOrderPageCount(innerPageCount: number): number {
  if (!isGelatoInnerPageCountSupported(innerPageCount)) {
    throw new Error(`Gelato requires an even interior page count from ${GELATO_MIN_PAGES} to ${GELATO_MAX_PAGES}.`);
  }
  // Cover-inclusive product count used for shipping quotes.
  return innerPageCount + COVER_FACE_COUNT;
}

export type ShippingService = "standard" | "express";

export type ShippingDateRange = { minDate: string; maxDate: string };

export type BookShippingQuote = {
  service: ShippingService;
  methodUid: string;
  methodName: string;
  cents: number;
  innerPageCount: number;
  minDays: number;
  maxDays: number;
  minDate?: string;
  maxDate?: string;
  deliveryWindow?: ShippingDateRange;
  holidayUpgradeEligible?: true;
  expressUpgrade?: Pick<BookShippingQuote, "methodUid" | "methodName" | "cents" | "minDays" | "maxDays" | "deliveryWindow"> | null;
  holidayUpgrade?: {
    methodUid: string;
    methodName: string;
    cents: number;
  } & ShippingDateRange | null;
};
