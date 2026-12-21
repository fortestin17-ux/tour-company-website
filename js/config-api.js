/* =========================================================================
   SAMPLE TOURS – site config API

   Single read/write surface for the admin-editable config blob
   (I18N_OVERRIDES, BRAND_*, FONT, ADMIN_NOTICE, SETTINGS_OVERRIDES,
   IMAGE_OVERRIDES, SOCIAL_LINKS, TOUR_HOURS, EMAIL_TEMPLATES, PAYMENTS…).
   js/app.js reads it, js/admin.js reads and writes it.

   Storage is decided by js/backend.js: Supabase `site_config` row when the
   backend is configured, this browser's localStorage in demo mode.
   saveConfig(patch) is a shallow top-level merge in both cases.
   ========================================================================= */
window.ConfigAPI = (function () {
  const BE = window.SiteBackend;

  /** @returns {Promise<object>} the full config blob, or {} if none saved yet. */
  async function getConfig() {
    await BE.ready;
    return BE.getConfig();
  }

  /**
   * @param {object} patch  top-level keys replace the stored ones wholesale
   * @returns {Promise<object>} the full config blob after the merge.
   */
  async function saveConfig(patch) {
    await BE.ready;
    return BE.saveConfig(patch);
  }

  return { getConfig, saveConfig };
})();
