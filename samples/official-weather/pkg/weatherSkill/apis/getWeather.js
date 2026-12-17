module.exports = async function getWeather(params) {
  const city = params?.city;
  const temperatureC = 26;
  const condition = '晴';
  const text = `${city} 当前 ${temperatureC}°C，${condition}。`;
  return {
    isError: false,
    content: [{ type: 'text', text }],
    structuredContent: { city, temperatureC, condition },
  };
};