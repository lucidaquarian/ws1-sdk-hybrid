import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { patchConfigXml } = createRequire(import.meta.url)('../../cordova/hooks/ios-preferences.js');

const widget = (body) => `<?xml version='1.0' encoding='utf-8'?>\n<widget id="com.example">\n${body}</widget>\n`;

describe('ios-preferences hook', () => {
  it('adds an ios platform section to an app config.xml', () => {
    const out = patchConfigXml(widget('    <content src="index.html" />\n'), true);
    expect(out).toContain(
      '    <platform name="ios">\n        <preference name="deployment-target" value="17.0" />\n' +
        '        <preference name="SwiftVersion" value="5.0" />\n    </platform>\n</widget>',
    );
    expect(patchConfigXml(out, true)).toBe(out);
  });

  it('overrides a lower global deployment target inside the ios section', () => {
    const src = widget(
      '    <preference name="deployment-target" value="15.0" />\n    <platform name="ios">\n        <icon src="a.png" />\n    </platform>\n',
    );
    const out = patchConfigXml(src, true);
    expect(out).toContain('<preference name="deployment-target" value="15.0" />');
    expect(out).toMatch(/<platform name="ios">\n {8}<preference name="deployment-target" value="17.0" \/>/);
  });

  it('raises a lower value in place and keeps higher values and an existing Swift version', () => {
    const src = widget(
      '    <platform name="ios">\n        <preference name="deployment-target" value="16" />\n        <preference name="SwiftVersion" value="6.0" />\n    </platform>\n',
    );
    const out = patchConfigXml(src, true);
    expect(out).toContain('<preference name="deployment-target" value="17.0" />');
    expect(out).toContain('<preference name="SwiftVersion" value="6.0" />');
    const high = widget(
      '    <preference name="deployment-target" value="18.2" />\n    <preference name="swiftversion" value="5.10" />\n',
    );
    expect(patchConfigXml(high, true)).toBe(high);
  });

  it('edits the platform copy at the top level', () => {
    const out = patchConfigXml(widget('    <preference name="deployment-target" value="13.0" />\n'), false);
    expect(out).toContain('<preference name="deployment-target" value="17.0" />');
    expect(out).toContain('    <preference name="SwiftVersion" value="5.0" />\n</widget>');
    expect(out).not.toContain('<platform');
  });
});
