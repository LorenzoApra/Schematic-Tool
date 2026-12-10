import catalog from '../../public/library.json' with { type: 'json' }
import type { DeviceCategory, DeviceDefinition } from '../types/schematic'

// The same GitHub file is bundled into both builds as an offline fallback.
export const deviceCategories = catalog.categories as DeviceCategory[]
export const devices = catalog.deviceList as DeviceDefinition[]
