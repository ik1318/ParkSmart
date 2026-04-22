export type AvailabilityStatus = "Full" | "Limited" | "Available";

export type LotType = "C" | "H" | "S" | "Y";

export type Carpark = {
  carpark_id: string;
  postal_code: string;
  address: string;
  latitude: number;
  longitude: number;
  total_lots: number;
  carpark_type: "Multi-storey" | "Surface" | "Basement" | "Unknown";
  is_shaded: boolean;
  current_availability: number;
  availability_status: AvailabilityStatus;
  estimated_total_cost?: number;
  recommendation_score?: number;
  /** Raw metadata needed by the pricing engine */
  short_term_parking: string | null;
  night_parking: boolean;
};

export type PredictionResponse = {
  timestamp: string;
  carpark_prediction: number[];
};

export type RecommendationFilters = {
  lotType?: LotType;
  nightParkingOnly: boolean;
  freeParkingOnly: boolean;
  radiusKm: number;
  availability?: AvailabilityStatus;
  type?: Carpark["carpark_type"];
  priceWeight: number;
  proximityWeight: number;
  typeWeight: number;
};
