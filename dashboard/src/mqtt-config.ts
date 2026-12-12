export const brokerUrl = import.meta.env.VITE_MQTT_URL || 'ws://127.0.0.1:9001'
export const brokerOptions = {
  reconnectPeriod: 3000,
  connectTimeout: 5000,
  username: import.meta.env.VITE_MQTT_USERNAME,
  password: import.meta.env.VITE_MQTT_PASSWORD,
}
