export type DeviceCredentials = {
  deviceId: string;
  authSecret: string;
};

export type DeviceProvisioningPayload = {
  type: 'vera.device.provisioning';
  version: 1;
  device_id: string;
  auth_secret: string;
};

export type DeviceSession = {
  access_token: string;
  refresh_token: string;
  expires_at: string;
  carNumber: string;
};

export type EmergencyCall = {
  id: string;
  device_access_session_id: string;
  status: 'active' | 'completed' | 'cancelled';
  started_at: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ChecklistSummary = {
  id: string;
  name: string;
  description: string;
  sickness_id: string;
  published_version_id: string;
  version: number;
};

export type ChecklistRun = {
  id: string;
  checklist_version_id: string;
  device_access_session_id: string;
  emergency_call_id: string;
  status: 'in_progress' | 'completed' | 'cancelled';
  started_at: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ChecklistOption = {
  id: string;
  option?: string;
  value?: string;
  label?: string;
  position?: number;
};

export type ChecklistQuestion = {
  id: string;
  question: string;
  type: 'single' | 'multiple' | 'text' | 'boolean' | 'number';
  position: number;
  required: boolean;
  options: ChecklistOption[];
};

export type ChecklistForm = {
  checklist_run_id: string;
  checklist_version_id: string;
  questions: ChecklistQuestion[];
};

export type ChecklistAnswer = {
  id: string;
  checklist_run_id: string;
  checklist_question_id: string;
  value: string;
  option_ids: string[];
  created_at: string;
  updated_at: string;
};

export type ChecklistResult = {
  id: string;
  checklist_run_id: string;
  checklist_rule_id: string;
  checklist_result_id: string;
  title: string;
  message: string;
  calculated_at: string;
};

export type TrackingPolicy = {
  active_call_interval_seconds: number;
  device_location_interval_seconds: number;
  max_accuracy_meters: number;
  location_freshness_seconds: number;
  eta_average_speed_kmh: number;
  eta_road_distance_factor: number;
  updated_at: string;
};

export type ArrivalEstimate = {
  emergency_call_id: string;
  emergency_call_destination_id: string;
  hospital_id: string;
  hospital_name: string;
  hospital_address: string;
  hospital_latitude?: number | null;
  hospital_longitude?: number | null;
  vehicle_id: string;
  car_number: string;
  location_captured_at: string;
  location_accuracy_meters: number;
  location_is_fresh: boolean;
  location_age_seconds: number;
  distance_meters: number;
  estimated_travel_seconds: number;
  estimated_arrival_at: string;
  calculation_method: string;
  calculated_at: string;
  updated_at: string;
};

export type CallLocation = {
  id: string;
  emergency_call_id: string;
  latitude: number;
  longitude: number;
  accuracy_meters: number;
  captured_at: string;
  received_at: string;
  is_fresh: boolean;
  age_seconds: number;
};

export type OperatingRoomStatus = 'ready' | 'occupied' | 'maintenance';

export type DestinationOperatingRoom = {
  id: string;
  label: string;
  status: OperatingRoomStatus;
};

export type DestinationCandidate = {
  id: string;
  hospital_id: string;
  name: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  position: number;
  created_at: string;
  operating_rooms: DestinationOperatingRoom[];
  operating_available: boolean;
};

export type Destination = {
  id: string;
  emergency_call_id: string;
  checklist_run_result_id: string;
  checklist_result_routing_id: string;
  routing_type: 'fixed' | 'by_service_area' | 'by_tag';
  status: 'selected' | 'awaiting_selection' | 'no_candidates';
  selected_hospital_id: string | null;
  emergency_call_location_id: string | null;
  resolved_at: string;
  selected_at: string | null;
  candidates: DestinationCandidate[];
  created_at: string;
  updated_at: string;
};

export type ApiEnvelope<T> = { data: T };
