/** Parameter contract for the current conventional jet flight model.
 * Does not yet describe arbitrary propulsion, gear layouts or aircraft systems.
 */
export interface AircraftDefinition {
  readonly id: string;
  readonly FLAP_SETTINGS: readonly { readonly name: string; readonly lift: number; readonly blowLift: number; readonly drag: number; readonly pitchMoment: number }[];
  readonly wingAreaSquareMetres: number;
  readonly wingSpanMetres: number;
  readonly meanChordMetres: number;
  readonly maxThrustNewtons: number;
  readonly TAKEOFF_MASS_KG: number;
  readonly CRUISE_MASS_KG: number;
  readonly FUEL_CAPACITY_KG: number;
  readonly ZERO_FUEL_MASS_KG: number;
  readonly fuelKgPerNewtonSecond: number;
  readonly inertiaAtTakeoffKgM2: Readonly<{ x: number; y: number; z: number }>;
  readonly throttleRatePerSecond: number;
  readonly pitchTrimRatePerSecond: number;
  readonly trimLimits: readonly [number, number];
  readonly pitchStiffness: number;
  readonly elevatorPower: number;
  readonly maximumStickGearing: number;
  readonly gearingExponent: number;
  readonly aileronPower: number;
  readonly gearStaticDeflection: number;
  readonly gearHeight: number;
  readonly mainGearX: number;
  readonly gearContacts: ReadonlyArray<Readonly<{ x: number; y: number; z: number; share: number }>>;
  readonly bellyContacts: ReadonlyArray<Readonly<{ x: number; y: number; z: number; share: number }>>;
  readonly gearStiffness: number;
  readonly gearDamping: number;
  readonly maximumGearTravel: number;
  readonly rollingResistance: number;
  readonly brakingGrip: number;
  readonly tyreSideGrip: number;
  readonly maximumSteeringRadians: number;
  readonly steeringWashoutMps: number;
  readonly liftCurve: ReadonlyArray<readonly [number, number]>;
}
