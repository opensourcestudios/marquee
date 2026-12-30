// How Marquee introduces itself to the free services it asks. They want to be able to reach a project, so this gives its web address if package.json has one. Nothing about you is sent.
const { version, homepage } = require('../package.json'); module.exports = `Marquee/${version}${homepage ? ` (${homepage})` : ''}`;
