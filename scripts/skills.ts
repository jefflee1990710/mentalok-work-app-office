/** @module office/build/skills — validate skill paths before Vite reads the sources. */
import assert from 'node:assert/strict';

interface Skill { name: string; description: string; path: string }

export function officeSkills(value: unknown): Skill[] {
  assert(Array.isArray(value) && value.length > 0 && value.length <= 8);
  const names = new Set<string>();
  for (const entry of value) {
    const { name, description, path } = entry;
    assert.deepEqual(entry, { name, description, path });
    assert(typeof name === 'string' && name.length <= 48 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name));
    assert(!names.has(name));
    names.add(name);
    assert(typeof description === 'string' && description.trim() && /^[ -~]{1,200}$/.test(description));
    assert.equal(path, `skills/${name}/SKILL.md`);
  }
  return value;
}
