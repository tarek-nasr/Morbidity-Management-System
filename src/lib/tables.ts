/**
 * Table services for the M&M Dataverse environment (see dataverse.ts). They keep the names and
 * call shapes of the generated per-table services, so screens only change their import.
 */
import { dataverseTable } from './dataverse';
import type { Businessunits } from '../generated/models/BusinessunitsModel';
import type { Cr603_chklst_departmentses } from '../generated/models/Cr603_chklst_departmentsesModel';
import type { Crd04_specialtieses } from '../generated/models/Crd04_specialtiesesModel';
import type { Ipd_visits } from '../generated/models/Ipd_visitsModel';
import type { Morbidit_additionalremarks } from '../generated/models/Morbidit_additionalremarksModel';
import type { Morbidit_capaaction_pitfallses } from '../generated/models/Morbidit_capaaction_pitfallsesModel';
import type { Morbidit_capaactionses } from '../generated/models/Morbidit_capaactionsesModel';
import type { Morbidit_capas } from '../generated/models/Morbidit_capasModel';
import type { Morbidit_casescenarioattachments } from '../generated/models/Morbidit_casescenarioattachmentsModel';
import type { Morbidit_casescenarios } from '../generated/models/Morbidit_casescenariosModel';
import type { Morbidit_clinicalappraisals } from '../generated/models/Morbidit_clinicalappraisalsModel';
import type { Morbidit_maiscorings } from '../generated/models/Morbidit_maiscoringsModel';
import type { Morbidit_morbidityattendee_departments } from '../generated/models/Morbidit_morbidityattendee_departmentsModel';
import type { Morbidit_morbidityattendee_specialtieses } from '../generated/models/Morbidit_morbidityattendee_specialtiesesModel';
import type { Morbidit_morbidityattendee_userses } from '../generated/models/Morbidit_morbidityattendee_usersesModel';
import type { Morbidit_morbidityattendees } from '../generated/models/Morbidit_morbidityattendeesModel';
import type { Morbidit_morbiditycases } from '../generated/models/Morbidit_morbiditycasesModel';
import type { Morbidit_morbiditypitfallses } from '../generated/models/Morbidit_morbiditypitfallsesModel';
import type { Morbidit_peerreviews } from '../generated/models/Morbidit_peerreviewsModel';
import type { Morbidit_physicianfeedbacks } from '../generated/models/Morbidit_physicianfeedbacksModel';
import type { Roles } from '../generated/models/RolesModel';
import type { Systemusers } from '../generated/models/SystemusersModel';

export const BusinessunitsService = dataverseTable<Businessunits>('businessunits');
export const Cr603_chklst_departmentsesService = dataverseTable<Cr603_chklst_departmentses>('cr603_chklst_departmentses');
export const Crd04_specialtiesesService = dataverseTable<Crd04_specialtieses>('crd04_specialtieses');
export const Ipd_visitsService = dataverseTable<Ipd_visits>('ipd_visits');
export const Morbidit_additionalremarksService = dataverseTable<Morbidit_additionalremarks>('morbidit_additionalremarks');
export const Morbidit_capaaction_pitfallsesService = dataverseTable<Morbidit_capaaction_pitfallses>('morbidit_capaaction_pitfallses');
export const Morbidit_capaactionsesService = dataverseTable<Morbidit_capaactionses>('morbidit_capaactionses');
export const Morbidit_capasService = dataverseTable<Morbidit_capas>('morbidit_capas');
export const Morbidit_casescenarioattachmentsService = dataverseTable<Morbidit_casescenarioattachments>('morbidit_casescenarioattachments');
export const Morbidit_casescenariosService = dataverseTable<Morbidit_casescenarios>('morbidit_casescenarios');
export const Morbidit_clinicalappraisalsService = dataverseTable<Morbidit_clinicalappraisals>('morbidit_clinicalappraisals');
export const Morbidit_maiscoringsService = dataverseTable<Morbidit_maiscorings>('morbidit_maiscorings');
export const Morbidit_morbidityattendee_departmentsService = dataverseTable<Morbidit_morbidityattendee_departments>('morbidit_morbidityattendee_departments');
export const Morbidit_morbidityattendee_specialtiesesService = dataverseTable<Morbidit_morbidityattendee_specialtieses>('morbidit_morbidityattendee_specialtieses');
export const Morbidit_morbidityattendee_usersesService = dataverseTable<Morbidit_morbidityattendee_userses>('morbidit_morbidityattendee_userses');
export const Morbidit_morbidityattendeesService = dataverseTable<Morbidit_morbidityattendees>('morbidit_morbidityattendees');
export const Morbidit_morbiditycasesService = dataverseTable<Morbidit_morbiditycases>('morbidit_morbiditycases');
export const Morbidit_morbiditypitfallsesService = dataverseTable<Morbidit_morbiditypitfallses>('morbidit_morbiditypitfallses');
export const Morbidit_peerreviewsService = dataverseTable<Morbidit_peerreviews>('morbidit_peerreviews');
export const Morbidit_physicianfeedbacksService = dataverseTable<Morbidit_physicianfeedbacks>('morbidit_physicianfeedbacks');
export const RolesService = dataverseTable<Roles>('roles');
export const SystemusersService = dataverseTable<Systemusers>('systemusers');
