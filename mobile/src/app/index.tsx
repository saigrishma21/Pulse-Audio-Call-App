import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Alert,
} from "react-native";
import axios from "axios";

const API = "http://localhost:5000";

export default function HomeScreen() {
  const [screen, setScreen] = useState("login");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [devOtp, setDevOtp] = useState("");
  const [token, setToken] = useState("");
  const [balance, setBalance] = useState(0);
  const [listenerId, setListenerId] = useState(1);
  const [callId, setCallId] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [loading, setLoading] = useState(false);

  const headers = {
    Authorization: `Bearer ${token}`,
  };

  const formatTime = (time: number) => {
    const min = Math.floor(time / 60);
    const sec = time % 60;
    return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  };

  const refreshWallet = async () => {
    const response = await axios.get(`${API}/wallet`, { headers });
    setBalance(response.data.balance);
  };

  // Request OTP
  const requestOTP = async () => {
    if (phone.length < 10) {
      Alert.alert("Invalid phone", "Enter a valid phone number.");
      return;
    }

    try {
      setLoading(true);

      const response = await axios.post(`${API}/auth/otp/request`, {
        phone,
      });

      setDevOtp(response.data.dev_otp || "");
      setScreen("otp");
      Alert.alert("OTP requested", "Check the development OTP shown below.");
    } catch (error: any) {
      Alert.alert("Error", error.response?.data?.message || "Server connection failed");
    } finally {
      setLoading(false);
    }
  };

  // Verify OTP
  const verifyOTP = async () => {
    try {
      setLoading(true);

      const response = await axios.post(`${API}/auth/otp/verify`, {
        phone,
        code: otp,
      });

      setToken(response.data.token);
      setScreen("home");

      const walletResponse = await axios.get(`${API}/wallet`, {
        headers: {
          Authorization: `Bearer ${response.data.token}`,
        },
      });

      setBalance(walletResponse.data.balance);
    } catch (error: any) {
      Alert.alert("Login failed", error.response?.data?.message || "Invalid OTP");
    } finally {
      setLoading(false);
    }
  };

  // Top up wallet
  const topUp = async (amount: number) => {
    try {
      await axios.post(
        `${API}/wallet/topups`,
        { amount },
        { headers }
      );

      await refreshWallet();
      Alert.alert("Success", `₹${amount} added to your wallet.`);
    } catch (error: any) {
      Alert.alert("Error", error.response?.data?.message || "Top-up failed");
    }
  };

  // Start call
  const startCall = async () => {
    try {
      const response = await axios.post(
        `${API}/calls/start`,
        { listener_id: listenerId },
        { headers }
      );

      setCallId(response.data.call_id);
      setSeconds(0);
      setScreen("call");
      await refreshWallet();
    } catch (error: any) {
      Alert.alert("Unable to start call", error.response?.data?.message || "Call failed");
    }
  };

  // Heartbeat every 15 seconds
  useEffect(() => {
    if (!callId || screen !== "call") return;

    const interval = setInterval(async () => {
      try {
        const response = await axios.post(
          `${API}/calls/${callId}/heartbeat`,
          {},
          { headers }
        );

        await refreshWallet();

        if (response.data.ended) {
          setCallId(null);
          setScreen("home");
          Alert.alert("Call ended", response.data.message);
        }
      } catch {
        Alert.alert("Connection error", "Could not update call status.");
      }
    }, 15000);

    return () => clearInterval(interval);
  }, [callId, screen, token]);

  // Call timer
  useEffect(() => {
    if (screen !== "call") return;

    const interval = setInterval(() => {
      setSeconds((previous) => previous + 1);
    }, 1000);

    return () => clearInterval(interval);
  }, [screen]);

  // End call
  const endCall = async () => {
    if (!callId) return;

    try {
      await axios.post(
        `${API}/calls/${callId}/end`,
        {},
        { headers }
      );

      setCallId(null);
      setScreen("home");
      await refreshWallet();
    } catch (error: any) {
      Alert.alert("Error", error.response?.data?.message || "Unable to end call");
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.logo}>pulse.</Text>
        <Text style={styles.tagline}>Every conversation matters.</Text>

        {screen === "login" && (
          <View style={styles.card}>
            <Text style={styles.heading}>Welcome to Pulse</Text>
            <Text style={styles.subtitle}>Login with your mobile number</Text>

            <TextInput
              style={styles.input}
              placeholder="Enter phone number"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />

            <TouchableOpacity style={styles.button} onPress={requestOTP}>
              <Text style={styles.buttonText}>
                {loading ? "Please wait..." : "Get OTP"}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {screen === "otp" && (
          <View style={styles.card}>
            <Text style={styles.heading}>OTP Verification</Text>
            <Text style={styles.subtitle}>Enter the OTP sent to your phone</Text>

            {devOtp ? (
              <Text style={styles.otpHint}>Development OTP: {devOtp}</Text>
            ) : null}

            <TextInput
              style={styles.input}
              placeholder="Enter OTP"
              keyboardType="number-pad"
              maxLength={6}
              value={otp}
              onChangeText={setOtp}
            />

            <TouchableOpacity style={styles.button} onPress={verifyOTP}>
              <Text style={styles.buttonText}>
                {loading ? "Verifying..." : "Verify & Login"}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {screen === "home" && (
          <View>
            <View style={styles.wallet}>
              <Text style={styles.walletLabel}>YOUR WALLET BALANCE</Text>
              <Text style={styles.balance}>₹{balance.toFixed(2)}</Text>
              <Text style={styles.walletLabel}>Available credits</Text>
            </View>

            <Text style={styles.heading}>Add Money</Text>

            <View style={styles.row}>
              {[10, 50, 100].map((amount) => (
                <TouchableOpacity
                  key={amount}
                  style={styles.amountButton}
                  onPress={() => topUp(amount)}
                >
                  <Text style={styles.amountText}>+ ₹{amount}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.heading}>Available Listener</Text>

            <View style={styles.listener}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>A</Text>
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.listenerName}>Asha</Text>
                <Text style={styles.online}>● Available now</Text>
                <Text style={styles.subtitle}>₹1 per started minute</Text>
              </View>
            </View>

            <TouchableOpacity style={styles.button} onPress={startCall}>
              <Text style={styles.buttonText}>Start Audio Call</Text>
            </TouchableOpacity>
          </View>
        )}

        {screen === "call" && (
          <View style={styles.callCard}>
            <View style={styles.avatarLarge}>
              <Text style={styles.avatarLargeText}>A</Text>
            </View>

            <Text style={styles.heading}>Talking with Asha</Text>
            <Text style={styles.online}>● Call in progress</Text>

            <Text style={styles.timer}>{formatTime(seconds)}</Text>

            <Text style={styles.subtitle}>₹1 per started minute</Text>
            <Text style={styles.balance}>₹{balance.toFixed(2)}</Text>

            <TouchableOpacity style={styles.endButton} onPress={endCall}>
              <Text style={styles.buttonText}>End Call</Text>
            </TouchableOpacity>

            <Text style={styles.note}>
              Audio transport is not connected yet. This is the call interface.
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F7F6",
  },
  content: {
    flexGrow: 1,
    padding: 24,
    justifyContent: "center",
  },
  logo: {
    fontSize: 42,
    fontWeight: "bold",
    color: "#087F5B",
    textAlign: "center",
  },
  tagline: {
    textAlign: "center",
    color: "#777",
    marginBottom: 35,
  },
  card: {
    backgroundColor: "#FFFFFF",
    padding: 25,
    borderRadius: 20,
    elevation: 3,
  },
  heading: {
    fontSize: 23,
    fontWeight: "bold",
    color: "#173B31",
    marginBottom: 15,
    marginTop: 20,
  },
  subtitle: {
    color: "#777",
    marginBottom: 15,
  },
  input: {
    backgroundColor: "#F3F5F4",
    padding: 16,
    borderRadius: 12,
    marginVertical: 12,
    fontSize: 16,
  },
  button: {
    backgroundColor: "#087F5B",
    padding: 17,
    borderRadius: 13,
    alignItems: "center",
    marginTop: 15,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "bold",
  },
  otpHint: {
    color: "#087F5B",
    fontWeight: "bold",
    marginVertical: 10,
  },
  wallet: {
    backgroundColor: "#087F5B",
    padding: 25,
    borderRadius: 20,
    marginBottom: 15,
  },
  walletLabel: {
    color: "#D8F5E8",
    fontSize: 13,
  },
  balance: {
    fontSize: 34,
    fontWeight: "bold",
    color: "#FFFFFF",
    marginVertical: 8,
  },
  row: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 10,
  },
  amountButton: {
    flex: 1,
    padding: 15,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    alignItems: "center",
  },
  amountText: {
    color: "#087F5B",
    fontWeight: "bold",
  },
  listener: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    padding: 18,
    borderRadius: 15,
    marginVertical: 10,
  },
  avatar: {
    width: 55,
    height: 55,
    borderRadius: 30,
    backgroundColor: "#D8F5E8",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 15,
  },
  avatarText: {
    fontSize: 25,
    color: "#087F5B",
    fontWeight: "bold",
  },
  listenerName: {
    fontSize: 19,
    fontWeight: "bold",
    color: "#173B31",
  },
  online: {
    color: "#087F5B",
    marginVertical: 5,
  },
  callCard: {
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    padding: 25,
    borderRadius: 20,
  },
  avatarLarge: {
    width: 120,
    height: 120,
    borderRadius: 70,
    backgroundColor: "#D8F5E8",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 20,
  },
  avatarLargeText: {
    fontSize: 55,
    fontWeight: "bold",
    color: "#087F5B",
  },
  timer: {
    fontSize: 45,
    fontWeight: "bold",
    color: "#173B31",
    marginVertical: 20,
  },
  endButton: {
    backgroundColor: "#D93025",
    padding: 17,
    borderRadius: 30,
    width: "100%",
    alignItems: "center",
    marginTop: 25,
  },
  note: {
    color: "#888",
    fontSize: 12,
    textAlign: "center",
    marginTop: 20,
  },
});