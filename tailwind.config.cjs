// 只給封面用：加 tw- 前綴、關掉 preflight，避免影響主程式的 app.css
module.exports = {
  prefix: 'tw-',
  content: ['./assets/js/cover.js', './cover.html'],
  corePlugins: { preflight: false },
  theme: { extend: {} },
};
