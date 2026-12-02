module.exports = function (api) {
  api.cache(true);
  // O babel-preset-expo já inclui o plugin do react-native-worklets (Reanimated).
  return {
    presets: ['babel-preset-expo'],
  };
};
