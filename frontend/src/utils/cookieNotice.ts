export const cookieNoticeStorageKey = "av-services:cookie-notice:v1";
export const cookieNoticeOpenEvent = "av-services:open-cookie-notice";

export function openCookieNotice() {
  window.dispatchEvent(new Event(cookieNoticeOpenEvent));
}
