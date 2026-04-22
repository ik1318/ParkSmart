import React, { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator, Pressable, useWindowDimensions } from "react-native";
import { LineChart } from "react-native-chart-kit";
import {
  fetchHistory,
  fetchPrediction,
  fetchTrend,
  type HistoryResponse,
  type PredictionResponse,
  type TrendResponse,
} from "../api/client";

type Tab = "past" | "forecast" | "typical";

interface Props {
  carparkId: string;
}

const CHART_HEIGHT = 220;

export function CarparkTrendsChart({ carparkId }: Props) {
  const [tab, setTab] = useState<Tab>("forecast");
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [trend, setTrend] = useState<TrendResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const { width: windowWidth } = useWindowDimensions();

  useEffect(() => {
    if (!carparkId) return;
    let cancelled = false;
    setIsLoading(true);
    const run = async () => {
      if (tab === "forecast" && !prediction) {
        const r = await fetchPrediction(carparkId);
        if (!cancelled) setPrediction(r);
      } else if (tab === "past" && !history) {
        const to = new Date();
        to.setDate(to.getDate() + 1); // to_date is exclusive in backend (< to_ts), so add 1 day
        const from = new Date();
        from.setDate(from.getDate() - 1);
        const r = await fetchHistory(carparkId, from, to);
        if (!cancelled) setHistory(r);
      } else if (tab === "typical" && !trend) {
        const r = await fetchTrend(carparkId, "C", 7);
        if (!cancelled) setTrend(r);
      }
      if (!cancelled) setIsLoading(false);
    };
    void run();
    return () => { cancelled = true; };
  }, [carparkId, tab, prediction, history, trend]);

  // Reset fetched data when carpark changes
  useEffect(() => {
    setPrediction(null);
    setHistory(null);
    setTrend(null);
  }, [carparkId]);

  const { dataset, title, subtitle } = useMemo(() => {
    // Helper to interpolate zeroes in a series
    const interpolateZeroes = (data: number[]) => {
      const result = [...data];
      const n = result.length;
      if (n === 0) return result;

      // Find first and last non-zero indices
      let first = -1, last = -1;
      for (let i = 0; i < n; i++) {
        if (result[i] !== 0) {
          if (first === -1) first = i;
          last = i;
        }
      }

      if (first === -1) return result; // All zeroes

      // Fill leading zeroes
      for (let i = 0; i < first; i++) result[i] = result[first];
      // Fill trailing zeroes
      for (let i = last + 1; i < n; i++) result[i] = result[last];

      // Fill gaps in between
      for (let i = first + 1; i < last; i++) {
        if (result[i] === 0) {
          let prev = i - 1;
          let next = i + 1;
          while (next < last && result[next] === 0) next++;
          
          const valPrev = result[prev];
          const valNext = result[next];
          result[i] = valPrev + (valNext - valPrev) * ((i - prev) / (next - prev));
        }
      }
      return result;
    };

    if (tab === "forecast") {
      if (!prediction) return { dataset: null, title: "Next 24h", subtitle: "Forecast availability" };
      // Forecast has 96 points (15-min). Group into 24 hourly points.
      const hourly = [];
      for (let i = 0; i < 24; i++) {
        const slice = prediction.carpark_prediction.slice(i * 4, (i + 1) * 4);
        const avg = slice.reduce((a, b) => a + b, 0) / (slice.length || 1);
        hourly.push(avg);
      }

      const now = new Date();
      const labels = new Array(24).fill("");
      for (let i = 0; i < 24; i += 6) {
        const t = new Date(now.getTime() + i * 60 * 60 * 1000);
        labels[i] = `${t.getHours().toString().padStart(2, "0")}:00`;
      }

      return {
        dataset: { labels, data: hourly },
        title: "Next 24h",
        subtitle: "Predicted available lots",
      };
    }

    if (tab === "past") {
      if (!history) return { dataset: null, title: "Past 24h", subtitle: "Actual availability" };
      const readings = history.readings;
      if (readings.length === 0) return { dataset: null, title: "Past 24h", subtitle: "No data" };
      
      // Map raw readings into 24 hourly buckets (last 24 clock hours, local time)
      const now = new Date();
      const hourlyData = new Array(24).fill(0);
      const hourlyCounts = new Array(24).fill(0);
      
      // Anchor: start of the current hour, 23 hours ago
      const currentHourStart = new Date(now);
      currentHourStart.setMinutes(0, 0, 0);
      const startTime = currentHourStart.getTime() - 23 * 60 * 60 * 1000;

      readings.forEach(r => {
        const t = new Date(r.timestamp);
        const diffHrs = Math.floor((t.getTime() - startTime) / (60 * 60 * 1000));
        if (diffHrs >= 0 && diffHrs < 24) {
          hourlyData[diffHrs] += r.lots_available;
          hourlyCounts[diffHrs]++;
        }
      });

      const avgHourly = hourlyData.map((s, i) => hourlyCounts[i] > 0 ? s / hourlyCounts[i] : 0);
      const interpolated = interpolateZeroes(avgHourly);
      
      const labels = new Array(24).fill("");
      for (let i = 0; i < 24; i += 6) {
        const t = new Date(startTime + i * 60 * 60 * 1000);
        labels[i] = `${t.getHours().toString().padStart(2, "0")}:00`;
      }

      return {
        dataset: { labels, data: interpolated },
        title: "Past 24h",
        subtitle: "Available lots · last 24 hours",
      };
    }

    // Typical week: group by local hour-of-day across the last 7 days
    if (!trend) return { dataset: null, title: "Typical", subtitle: "Average by hour" };
    const readings = trend.readings;
    if (readings.length === 0) return { dataset: null, title: "Typical", subtitle: "No data" };
    
    // new Date(bucket).getHours() returns LOCAL time — correct for SGT users
    const hourly = new Array(24).fill(0);
    const hourlyCounts = new Array(24).fill(0);
    
    readings.forEach((r) => {
      const h = new Date(r.bucket).getHours();
      hourly[h] += r.avg_available;
      hourlyCounts[h]++;
    });
    
    const finalData = hourly.map((s, i) => (hourlyCounts[i] > 0 ? s / hourlyCounts[i] : 0));
    const interpolated = interpolateZeroes(finalData);

    const labels = new Array(24).fill("");
    for (let i = 0; i < 24; i += 6) {
      labels[i] = `${i.toString().padStart(2, "0")}:00`;
    }

    return {
      dataset: { labels, data: interpolated },
      title: "Typical week",
      subtitle: "Avg available lots by hour · last 7 days",
    };
  }, [tab, prediction, history, trend]);

  const chartConfig = {
    backgroundColor: "#ffffff",
    backgroundGradientFrom: "#ffffff",
    backgroundGradientTo: "#ffffff",
    decimalPlaces: 0,
    color: (opacity = 1) => `rgba(14, 165, 233, ${opacity})`,
    labelColor: (opacity = 1) => `rgba(100, 116, 139, ${opacity})`,
    style: { borderRadius: 16 },
    propsForDots: { r: "3", strokeWidth: "1", stroke: "#0ea5e9" },
    propsForBackgroundLines: {
      strokeDasharray: "", // solid lines
      stroke: "#f1f5f9",
    },
  };

  return (
    <View style={styles.container}>
      <View style={styles.tabs}>
        {[
          { id: "past", label: "Past 24h" },
          { id: "forecast", label: "Forecast" },
          { id: "typical", label: "Typical" },
        ].map((t) => (
          <Pressable
            key={t.id}
            onPress={() => setTab(t.id as Tab)}
            style={[styles.tab, tab === t.id && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === t.id && styles.tabTextActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>

      {isLoading && !dataset ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color="#0ea5e9" />
          <Text style={styles.loadingText}>Loading…</Text>
        </View>
      ) : !dataset ? (
        <View style={styles.center}>
          <Text style={styles.noDataText}>No data available</Text>
        </View>
      ) : (
        <LineChart
          data={{
            labels: dataset.labels,
            datasets: [{ data: dataset.data, strokeWidth: 2 }],
          }}
          width={Math.min(windowWidth, 480) - 48}
          height={CHART_HEIGHT}
          chartConfig={chartConfig}
          bezier
          style={styles.chart}
          withInnerLines={true}
          withOuterLines={false}
          withVerticalLabels={true}
          withHorizontalLabels={true}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 16,
    padding: 16,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    overflow: "hidden",
  },
  tabs: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 12,
  },
  tab: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
  },
  tabActive: {
    borderColor: "#0ea5e9",
    backgroundColor: "#e0f2fe",
  },
  tabText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748b",
  },
  tabTextActive: {
    color: "#0369a1",
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0f172a",
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 12,
    color: "#64748b",
    marginBottom: 12,
  },
  center: {
    height: CHART_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  loadingText: { fontSize: 14, color: "#64748b" },
  noDataText: { fontSize: 14, color: "#64748b", textAlign: "center" },
  chart: {
    marginVertical: 8,
    marginLeft: -16,
    borderRadius: 16,
  },
});
