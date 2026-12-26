/** @module office/worksheets */
import { mountEditor } from '../../shared/editor.js';
import { showTable } from './table-editor.js';
mountEditor('xlsx',showTable);
import { prepareLocalDocument } from '../../shared/cowasm.js';

export const prepareCalc = prepareLocalDocument.bind(null, 'xlsx');
