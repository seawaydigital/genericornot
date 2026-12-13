/** Full-page navigation. Its own module so component tests can replace it. */
export function navigateTo(url: string): void {
  window.location.assign(url);
}
