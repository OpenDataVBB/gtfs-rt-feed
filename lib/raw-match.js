import {strictEqual} from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {createLogger} from './logger.js'
import {
	createFormatVdvAusIstFahrtAsGtfsRtTripUpdate,
} from './vdv-aus-istfahrt-as-gtfs-rt-tripupdate.js'
import {
	createMatchGtfsRtTripUpdateWithScheduleStopTimes,
} from './match-with-schedule-trip.js'

const VDV_FAHRTS_INCLUDE_SERVICE_STOPS = process.env.VDV_FAHRTS_INCLUDE_SERVICE_STOPS
	? JSON.parse(process.env.VDV_FAHRTS_INCLUDE_SERVICE_STOPS)
	: true
strictEqual(typeof VDV_FAHRTS_INCLUDE_SERVICE_STOPS, 'boolean', 'invalid $VDV_FAHRTS_INCLUDE_SERVICE_STOPS')

const formattingLogger = createLogger('formatting', {
	level: (process.env.LOG_LEVEL_FORMATTING || 'WARN').toLowerCase(),
})

const createMatchWithGtfs = async (cfg) => {
	const {
		logger,
	} = cfg

	const {
		formatVdvAusIstFahrtAsGtfsRtTripUpdate,
	} = await createFormatVdvAusIstFahrtAsGtfsRtTripUpdate({
		logger: formattingLogger,
	})
	const {
		matchGtfsRtTripUpdateWithScheduleStopTimes,
		stop: stopMatching,
		scheduleFeedDigest,
		scheduleFeedVersion,
	} = await createMatchGtfsRtTripUpdateWithScheduleStopTimes({
		logger,
	})
	const matchVdvAusIstFahrtWithGtfs = async (vdvAusIstFahrt) => {
		// todo: ignore IstFahrts without any realtime data
		// todo: handle .PrognoseMoeglich
		const isKomplettfahrt = vdvAusIstFahrt.Komplettfahrt === 'true'

		const unmatchedTripUpdate = formatVdvAusIstFahrtAsGtfsRtTripUpdate(vdvAusIstFahrt)
		const {
			tripUpdate,
			isMatched,
			isCached,
		} = await matchGtfsRtTripUpdateWithScheduleStopTimes(unmatchedTripUpdate, {
			tripUpdateIsExhaustive: isKomplettfahrt,
			tripUpdateIncludesServiceStops: VDV_FAHRTS_INCLUDE_SERVICE_STOPS,
		})
		// todo: trace-log unmatched & matched tripUpdate?
		return {
			item: tripUpdate,
			isMatched,
			isCached,
		}
	}

	const createMatchWithLogging = (kind, getLogCtx, match) => {
		const matchWithLogging = async (origItem) => {
			const logCtx = getLogCtx(origItem)

			const t0 = performance.now()
			// todo: error-log on failures?
			const {
				isMatched,
				isCached,
				item,
			} = await match(origItem)
			const matchingTime = Math.round((performance.now() - t0) * 100) / 100 // round to 2 digits

			logger.debug({
				...logCtx,
				isMatched, isCached,
				matchingTime,
			}, [
				isMatched ? 'matched' : 'failed to match',
				isCached ? 'from cache' : 'fresh',
				kind, 'in', matchingTime,
			].join(' '))

			return {
				item,
				isMatched, isCached,
				matchingTime,
			}
		}
		return matchWithLogging
	}

	const matchVdvAusIstFahrtWithLogging = createMatchWithLogging(
		'trip',
		trip => trip.id,
		matchVdvAusIstFahrtWithGtfs,
	)

	const stop = async () => {
		await stopMatching()
	}

	return {
		matchVdvAusIstFahrtWithGtfs: matchVdvAusIstFahrtWithLogging,
		stop,
		scheduleFeedDigest,
		scheduleFeedVersion,
	}
}

export {
	createMatchWithGtfs,
}
