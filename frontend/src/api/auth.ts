import axios from "axios";

export function getApiError(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    return error.response?.data?.detail ?? fallback;
  }
  if (error instanceof Error) return error.message;
  return fallback;
}

const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

type AuthResponse = {
  access_token?: string;
  token_type?: string;
  message?: string;
};

function shouldUseMock() {
  return process.env.EXPO_PUBLIC_USE_MOCK_AUTH === "1";
}

export async function loginWithEmail(email: string, password: string): Promise<AuthResponse> {
  if (shouldUseMock()) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    return { access_token: "mock-token", token_type: "bearer" };
  }

  const response = await axios.post<AuthResponse>(`${API_BASE_URL}/auth/login`, {
    email,
    password,
  });

  return response.data;
}

export async function registerWithEmail(
  name: string,
  email: string,
  password: string
): Promise<AuthResponse> {
  if (shouldUseMock()) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    return { message: `User ${name} registered.` };
  }

  const response = await axios.post<AuthResponse>(`${API_BASE_URL}/auth/register`, {
    name,
    email,
    password,
  });

  return response.data;
}
