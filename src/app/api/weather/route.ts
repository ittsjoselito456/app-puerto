import { route } from "@/lib/api";
import { getWeather } from "@/lib/weather";
export const GET = route({}, async ({ s }) => ({ weather: await getWeather(s) }));