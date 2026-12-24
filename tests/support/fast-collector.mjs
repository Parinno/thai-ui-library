// The collector pauses between requests, while a page settles and before a retry. A test has no use for those waits, so
// importing this sets the scale to zero for the test process: a capture run in-process takes no pause either, and every
// collector the test starts inherits it. Each retry and step still runs, in the same order.
process.env.COLLECTOR_PAUSE_SCALE = '0';
