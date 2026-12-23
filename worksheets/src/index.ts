/** @module office/worksheets */
import { mountEditor } from '../../shared/editor.js';
mountEditor('xlsx');
import { prepareLocalDocument } from '../../shared/cowasm.js';

export const prepareCalc = prepareLocalDocument.bind(null, 'xlsx');
