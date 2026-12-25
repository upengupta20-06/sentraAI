const Setting = require("../models/setting");
const { DEFAULT_SETTINGS } = require("../config/constants");

async function getSettings() {
  const saved = (await Setting.findById("app").lean()) || {};
  return {
    companyName: saved.companyName || DEFAULT_SETTINGS.companyName,
    slaHours: { ...DEFAULT_SETTINGS.slaHours, ...saved.slaHours },
    priorityCaps: { ...DEFAULT_SETTINGS.priorityCaps, ...saved.priorityCaps },
    warnPercent: saved.warnPercent ?? DEFAULT_SETTINGS.warnPercent,
    autoEscalate: saved.autoEscalate ?? DEFAULT_SETTINGS.autoEscalate,
  };
}

async function saveSettings(settings) {
  await Setting.findByIdAndUpdate("app", { $set: settings }, { upsert: true });
  return getSettings();
}

module.exports = { getSettings, saveSettings };
