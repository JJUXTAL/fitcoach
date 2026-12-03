import type { Sport } from '../db'

export const SPORTS: { key: Sport; label: string }[] = [
  { key: 'rennrad', label: 'Rennrad' },
  { key: 'gravel', label: 'Gravel' },
  { key: 'mtb', label: 'MTB' },
  { key: 'rolle', label: 'Rollentrainer' },
  { key: 'laufen', label: 'Laufen' },
  { key: 'studio', label: 'Fitnessstudio' },
  { key: 'matte', label: 'Matte / Mobility' },
]

const STRAVA_LABELS: Record<string, string> = {
  Ride: 'Rad',
  GravelRide: 'Gravel',
  MountainBikeRide: 'MTB',
  VirtualRide: 'Rolle',
  EBikeRide: 'E-Bike',
  Run: 'Laufen',
  TrailRun: 'Trail',
  VirtualRun: 'Laufband',
  Walk: 'Gehen',
  Hike: 'Wandern',
  WeightTraining: 'Kraft',
  Workout: 'Workout',
  Yoga: 'Yoga',
  Swim: 'Schwimmen',
}

export const sportLabel = (stravaType: string) => STRAVA_LABELS[stravaType] ?? stravaType
