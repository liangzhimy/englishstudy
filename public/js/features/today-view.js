// Today Main Tab — Delegates to the TikTok-style Full-Screen Vertical Swipe Feed ("刷")
export {
  renderSwipeFeedTab as renderTodayTab,
  renderFeedFilterSheet,
  renderUniversalIngestSheet,
  detectIngestKind,
  ingestUserSourceToFeed,
  hydratePreparedFeed,
  buildFeedBatch,
  launchPassageSwipeFeed,
  bindFeedEvents,
  handleFeedAction,
  stopFeedAudio
} from './swipe-feed.js';
