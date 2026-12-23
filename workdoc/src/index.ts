/** @module office/workdoc */
import { mountEditor } from '../../shared/editor.js';
mountEditor('docx');
import { prepareLocalDocument } from '../../shared/cowasm.js';

export const prepareWriter = prepareLocalDocument.bind(null, 'docx');
