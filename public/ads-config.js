// ============================================================================
// Hemant Bullion Pulse — Real Monetized Ad Configuration
// ============================================================================
// Choose ONE provider to earn money from real ads:
//
// OPTION 1: Google AdSense (requires an approved AdSense account + custom domain)
//   provider: 'adsense'
//   adsense: {
//     publisherId: 'ca-pub-1234567890123456',
//     slots: {
//       top: '1111111111',
//       mid: '2222222222',
//       bottom: '3333333333',
//     }
//   }
//
// OPTION 2: Adsterra / Monetag / Any Banner Ad Network HTML+Script Snippet
//   provider: 'custom'
//   custom: {
//     topHtml: '<script>...</script>',
//     midHtml: '<script>...</script>',
//     bottomHtml: '<script>...</script>',
//   }
//
// Set provider: 'none' until you paste your real publisher/slot details.
// ============================================================================

window.HEMANT_ADS_CONFIG = {
  provider: 'none', // 'adsense' | 'custom' | 'none'

  adsense: {
    publisherId: '', // e.g. 'ca-pub-XXXXXXXXXXXXXXXX'
    slots: {
      top: '', // Top Leaderboard Ad Unit Slot ID
      mid: '', // Mid-Page Banner Ad Unit Slot ID
      bottom: '', // Bottom Banner Ad Unit Slot ID
    },
  },

  custom: {
    topHtml: '',
    midHtml: '',
    bottomHtml: '',
  },
};

