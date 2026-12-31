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
  // Everything below is optional. Without it the model flies exactly as it did for the Buccaneer alone.
  /** Speed at which stick travel begins to be reduced, m/s. */
  readonly gearingReferenceMps?: number;
  /** Speed to fly down the final approach, knots. */
  readonly approachKnots?: number;
  /** Weight for a flight that begins on final. */
  readonly landingMassKg?: number;
  /** Flap blowing works by itself, so there is no switch for it. */
  readonly automaticBlow?: boolean;
  /** G shown as over the limit, and G that bends her if held. */
  readonly gLimits?: { readonly high: number; readonly low: number; readonly bendHigh: number; readonly bendLow: number };
  /** Use the standard atmosphere, and supersonic pitot pressure. For aircraft that go higher and faster than the first model was made for. */
  readonly standardAtmosphere?: boolean;
  readonly drag?: { readonly zeroLift: number; readonly induced: Curve; readonly wave: Curve };
  readonly lateral?: {
    readonly dihedral: number; readonly rollDamping: number; readonly rudderYaw: number;
    /** By angle of attack in degrees, clean: how well the ailerons still work, and how hard they pull the nose the wrong way. */
    readonly aileronWorth: Curve; readonly adverseYaw: Curve;
    /** Share of those two effects that remains with the flaps down. */
    readonly flapsDownShare: number;
  };
  /** Thrust against Mach number, as a share of the static figure, and how it falls with air density. */
  readonly thrustLapse?: { readonly densityExponent: number; readonly dry: Curve; readonly reheat: Curve };
  readonly reheat?: {
    /** Thrust added at full reheat, static at sea level. */
    readonly thrustNewtons: number;
    /** Lever position of the stop between full dry power and reheat, and how long to push against it. */
    readonly detent: number; readonly detentSeconds: number;
    /** Share of full reheat as soon as it lights. */
    readonly minimum: number;
    readonly fuelKgPerNewtonSecond: number;
  };
}
/** Points joined by straight lines, held level beyond the ends. */
export type Curve = ReadonlyArray<readonly [number, number]>;
