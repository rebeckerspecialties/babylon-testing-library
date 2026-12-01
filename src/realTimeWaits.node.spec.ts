/**
 * @jest-environment node
 *
 * Verifies realTimeWaits in a plain Node environment (where both real timers
 * and MessageChannel exist, and where fake timers may even be installed
 * before the module is first imported).
 */
import { readFile } from 'fs/promises';
import { waitForAllSettled, waitForRealTime } from './realTimeWaits';

describe('realTimeWaits in a node environment', () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    it('lets real file I/O finish while fake timers are installed', async () => {
        jest.useFakeTimers();
        const read = readFile(__filename, 'utf8');

        await waitForAllSettled([read], { timeout: 10000 });

        await expect(read).resolves.toContain('realTimeWaits in a node');
    });

    it('resolves once a fake-clock timer satisfies the condition', async () => {
        jest.useFakeTimers();
        let ready = false;
        setTimeout(() => {
            ready = true;
        }, 5000);

        await waitForRealTime(() => {
            if (!ready) {
                throw new Error('not yet');
            }
        });

        expect(ready).toBe(true);
    });

    it('does not spin thousands of fake-clock ticks during a 120ms real wait', async () => {
        jest.useFakeTimers();
        let polls = 0;

        await expect(
            waitForRealTime(
                () => {
                    polls += 1;
                    throw new Error('still waiting');
                },
                { timeout: 120, interval: 50 }
            )
        ).rejects.toThrow('still waiting');

        // Regression guard against unthrottled MessageChannel spinning
        // (~15,000+ iterations per 100ms in Node).
        expect(polls).toBeGreaterThanOrEqual(2);
        expect(polls).toBeLessThan(500);
    });

    it('still yields real I/O when fake timers were installed BEFORE the module loaded', async () => {
        jest.useFakeTimers();
        let isolatedWaitForAllSettled!: typeof waitForAllSettled;
        jest.isolateModules(() => {
            ({ waitForAllSettled: isolatedWaitForAllSettled } =
                jest.requireActual<typeof import('./realTimeWaits')>(
                    './realTimeWaits'
                ));
        });

        const read = readFile(__filename, 'utf8');
        await isolatedWaitForAllSettled([read], { timeout: 10000 });

        await expect(read).resolves.toContain('realTimeWaits in a node');
    });
});
