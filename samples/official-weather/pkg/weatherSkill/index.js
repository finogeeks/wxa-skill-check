const getWeather = require('./apis/getWeather');

const skill = wx.modelContext.createSkill('pkg/weatherSkill');
skill.registerAPI('getWeather', getWeather);