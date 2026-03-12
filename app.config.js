const { expo } = require("./app.json");

module.exports = ({ config }) => ({
  ...expo,
  extra: {
    ...(expo.extra ?? {}),
    ...(config?.extra ?? {}),
    eas: {
      ...(expo.extra?.eas ?? {}),
      ...(config?.extra?.eas ?? {}),
      projectId: "1e414c42-2292-4244-9231-516eb4ebd63c",
    },
    appPin: String(process.env.PIN ?? "").trim(),
  },
});
