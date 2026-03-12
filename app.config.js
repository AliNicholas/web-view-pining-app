module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...(config.extra ?? {}),
    adminPin: process.env.ADMIN_PIN ?? process.env.PIN ?? '',
  },
});
