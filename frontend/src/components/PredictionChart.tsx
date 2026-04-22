import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { LineChart } from 'react-native-chart-kit';
import { Dimensions } from 'react-native';
import { fetchPrediction, type PredictionResponse } from '../api/client';

const screenWidth = Dimensions.get('window').width;

interface Props {
  carparkId: string;
}

export function PredictionChart({ carparkId }: Props) {
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!carparkId) return;
    setIsLoading(true);
    fetchPrediction(carparkId)
      .then((data) => {
        setPrediction(data);
      })
      .catch((err) => {
        console.error("Prediction fetch failed:", err);
        setPrediction(null);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [carparkId]);

  if (isLoading) {
    return (
      <View style={styles.container}>
        <View style={styles.centerRow}>
          <ActivityIndicator size="small" color="#0ea5e9" />
          <Text style={styles.loadingText}>Forecasting availability…</Text>
        </View>
      </View>
    );
  }

  if (!prediction || !prediction.carpark_prediction.length) {
    return (
      <View style={styles.container}>
        <Text style={styles.noDataText}>No prediction data available</Text>
      </View>
    );
  }

  // Generate time labels for 24 hours in 15min intervals (96 points)
  const labels = [];
  const now = new Date();
  for (let i = 0; i < prediction.carpark_prediction.length; i++) {
    const time = new Date(now.getTime() + i * 15 * 60 * 1000);
    const hour = time.getHours();
    const minute = time.getMinutes();
    if (i % 4 === 0) { // Every hour
      labels.push(`${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`);
    } else {
      labels.push('');
    }
  }

  const data = {
    labels,
    datasets: [{
      data: prediction.carpark_prediction,
      color: (opacity = 1) => `rgba(14, 165, 233, ${opacity})`, // sky-500
      strokeWidth: 2,
    }],
  };

  const chartConfig = {
    backgroundColor: '#ffffff',
    backgroundGradientFrom: '#ffffff',
    backgroundGradientTo: '#ffffff',
    decimalPlaces: 0,
    color: (opacity = 1) => `rgba(14, 165, 233, ${opacity})`,
    labelColor: (opacity = 1) => `rgba(100, 116, 139, ${opacity})`,
    style: {
      borderRadius: 16,
    },
    propsForDots: {
      r: '3',
      strokeWidth: '2',
      stroke: '#0ea5e9',
    },
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>24-Hour Availability Forecast</Text>
      <Text style={styles.subtitle}>Predicted available parking lots</Text>
      <LineChart
        data={data}
        width={screenWidth - 48} // Account for padding
        height={220}
        chartConfig={chartConfig}
        bezier
        style={styles.chart}
        withInnerLines={false}
        withOuterLines={false}
        withVerticalLabels={true}
        withHorizontalLabels={true}
        fromZero={true}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 16,
    padding: 16,
    backgroundColor: '#ffffff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  centerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 14,
    color: '#64748b',
  },
  noDataText: {
    fontSize: 14,
    color: '#64748b',
    textAlign: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 12,
    color: '#64748b',
    marginBottom: 12,
  },
  chart: {
    marginVertical: 8,
    borderRadius: 16,
  },
});