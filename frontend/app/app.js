import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import axios from "axios";

export default function App() {
  const [msg, setMsg] = useState("loading...");

  useEffect(() => {
    // IMPORTANT:
    // If using Expo Go on phone, replace localhost with your PC LAN IP, e.g. 192.168.1.10
    axios.get("http://localhost:4000/health")
      .then(r => setMsg(JSON.stringify(r.data)))
      .catch(e => setMsg("API error: " + e.message));
  }, []);

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text>{msg}</Text>
    </View>
  );
}