import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  ParseBoolPipe,
  DefaultValuePipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { BookingStatus } from '@prisma/client';
import { isEnabled } from '../common/featureFlags';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { CopyBookingDto } from './dto/copy-booking.dto';
import { CreateSetDto } from './dto/create-set.dto';
import { UpdateSetDto } from './dto/update-set.dto';
import { ApplyPackageTemplateDto } from './dto/apply-package-template.dto';
import { UpdateBookingPackageDto } from './dto/update-booking-package.dto';
import { CreateChairDto } from './dto/create-chair.dto';
import { UpdateChairDto } from './dto/update-chair.dto';
import { AssignChairDto } from './dto/assign-chair.dto';
import { UpdateBandMemberDto } from './dto/update-band-member.dto';
import { ApplyLineupTemplateDto } from './dto/apply-lineup-template.dto';
import { UpdateLineupSegmentsDto } from './dto/update-lineup-segments.dto';
import { SetPackageLineupDto } from './dto/set-package-lineup.dto';
import { UpsertMusicFormConfigDto } from './dto/upsert-music-form-config.dto';
import { UpdateContractDto } from './dto/update-contract.dto';
import { UpdateChecklistItemDto } from './dto/update-checklist-item.dto';
import { CreateChecklistItemDto } from './dto/create-checklist-item.dto';
import { BookingChecklistItemResponseDto } from './dto/checklist-item-response.dto';
import { ApplicableReminderResponseDto } from './dto/applicable-reminder-response.dto';
import { RemindersQueryDto } from './dto/reminders-query.dto';
import { ReminderPreviewQueryDto } from './dto/reminder-preview-query.dto';
import { ReminderPreviewResponseDto } from './dto/reminder-preview-response.dto';
import { UpdateBookingSeriesDto } from './dto/update-booking-series.dto';
import { BookingResponseDto } from './dto/booking-response.dto';
import type { Request } from 'express';

type AuthedRequest = Request & { userId: string };

// Band members v1 (#879). Gated on FEATURE_BAND_MEMBERS, default-off — matches lineups.controller.ts:
// every band-roster route 404s with the flag off, so chairs are unreachable until the feature goes
// live (ADR-0072). Only the band-specific endpoints below call this; the rest of the booking API is
// untouched by the flag.
function assertBandMembersEnabled() {
  if (!isEnabled('FEATURE_BAND_MEMBERS')) throw new NotFoundException();
}

@ApiTags('Bookings')
@ApiBearerAuth('clerk-jwt')
@Controller('bookings')
export class BookingsController {
  constructor(private service: BookingsService) {}

  @ApiOperation({ summary: 'List bookings (returns all statuses when no status param supplied)' })
  @ApiQuery({ name: 'status', required: false, enum: BookingStatus, isArray: true, description: 'Filter by one or more statuses (repeat param for multiple)' })
  @ApiQuery({ name: 'q', required: false, description: 'Free-text search across customer name, email, title, venue, agent, series, event type, and notes' })
  @ApiQuery({ name: 'eventType', required: false, description: 'Filter by event type (equality match — e.g. WEDDING, CORPORATE)' })
  @ApiQuery({ name: 'from', required: false, description: 'Filter bookings on or after this date (ISO 8601 date, e.g. 2026-04-06)' })
  @ApiQuery({ name: 'to', required: false, description: 'Filter bookings on or before this date (ISO 8601 date, e.g. 2027-04-05)' })
  @Get()
  findAll(
    @Req() req: AuthedRequest,
    @Query('status') status?: string | string[],
    @Query('q') q?: string,
    @Query('eventType') eventType?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.findAll(req.userId, status, q, eventType, from, to);
  }

  @ApiOperation({ summary: 'Get dashboard action items for upcoming bookings' })
  @Get('actions')
  getActions(@Req() req: AuthedRequest) {
    return this.service.getActions(req.userId);
  }

  @ApiOperation({
    summary: 'Preview the "Remind me about" reminders for a booking about to be created at a status',
  })
  @ApiResponse({ status: 200, type: [ReminderPreviewResponseDto] })
  // Declared before @Get(':id') so the literal `checklist/reminders/preview` path is never captured
  // by the :id param route.
  @Get('checklist/reminders/preview')
  previewReminders(@Req() req: AuthedRequest, @Query() query: ReminderPreviewQueryDto) {
    return this.service.previewReminders(req.userId, query.status);
  }

  @ApiOperation({ summary: 'Get a booking by ID' })
  @ApiResponse({ status: 200, type: BookingResponseDto })
  @ApiResponse({ status: 404, description: 'Booking not found (or not owned by the caller).' })
  @Get(':id')
  findOne(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.service.findOne(req.userId, id);
  }

  @ApiOperation({ summary: 'Create a booking' })
  @ApiResponse({ status: 201, type: BookingResponseDto })
  @Post()
  create(@Req() req: AuthedRequest, @Body() dto: CreateBookingDto) {
    return this.service.create(req.userId, dto);
  }

  @ApiOperation({ summary: 'Copy a booking into the same series on a new date (clones content, resets lifecycle state)' })
  @ApiResponse({ status: 201, type: BookingResponseDto, description: 'The newly created booking.' })
  @ApiResponse({ status: 404, description: 'Source booking not found.' })
  @ApiResponse({ status: 409, description: 'Series invoice is locked — cannot copy into it.' })
  @Post(':id/copy')
  copy(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: CopyBookingDto) {
    return this.service.copyBooking(req.userId, id, dto);
  }

  // Success returns BookingResponseDto (ADR-0071); a customer-mismatch conflict returns
  // { requiresConfirmation: true, warning } instead — not modelled as a oneOf here, per the
  // summary text below covering the deviation.
  @ApiOperation({ summary: 'Assign or remove the booking from a series; returns requiresConfirmation on customer mismatch' })
  @ApiResponse({ status: 200, type: BookingResponseDto })
  @Patch(':id/series')
  updateSeries(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateBookingSeriesDto,
  ) {
    return this.service.updateSeries(req.userId, id, dto.seriesId ?? null, dto.confirm, dto.newSeriesLabel);
  }

  @ApiOperation({ summary: 'Update a booking' })
  // ADR-0071: returns the same mapped shape GET :id does (previously the raw Prisma row — #805).
  @ApiResponse({ status: 200, type: BookingResponseDto })
  @ApiResponse({ status: 404, description: 'Booking not found (or not owned by the caller).' })
  @Patch(':id')
  update(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateBookingDto,
  ) {
    return this.service.update(req.userId, id, dto);
  }

  @ApiOperation({ summary: 'Cancel a booking (sets status to CANCELLED)' })
  @Delete(':id')
  @HttpCode(204)
  delete(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.service.delete(req.userId, id);
  }

  @ApiOperation({ summary: 'Create a new contract for a booking from the contract template' })
  @Post(':id/contracts')
  createContract(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.service.createContract(req.userId, id);
  }

  @ApiOperation({ summary: 'Update a contract (edit content or manually mark signed)' })
  @Patch(':id/contracts/:contractId')
  updateContract(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('contractId') contractId: string,
    @Body() dto: UpdateContractDto,
  ) {
    return this.service.updateContract(req.userId, id, contractId, dto);
  }

  @ApiOperation({ summary: 'Transition a DRAFT contract to SENT' })
  @Post(':id/contracts/:contractId/send')
  @HttpCode(200)
  sendContract(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('contractId') contractId: string,
  ) {
    return this.service.sendContract(req.userId, id, contractId);
  }

  @ApiOperation({ summary: 'Delete a DRAFT contract (hard delete; only permitted for DRAFT status)' })
  @Delete(':id/contracts/:contractId')
  @HttpCode(204)
  deleteContract(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('contractId') contractId: string,
  ) {
    return this.service.deleteContract(req.userId, id, contractId);
  }

  @ApiOperation({ summary: 'Void a contract; pass confirmSignedVoid=true to void a SIGNED contract' })
  @Post(':id/contracts/:contractId/void')
  @HttpCode(204)
  voidContract(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('contractId') contractId: string,
    @Body('confirmSignedVoid', new DefaultValuePipe(false), ParseBoolPipe) confirmSignedVoid: boolean,
  ) {
    return this.service.voidContract(req.userId, id, contractId, confirmSignedVoid);
  }

  @ApiOperation({ summary: 'Get checklist items for a booking' })
  @ApiResponse({ status: 200, type: [BookingChecklistItemResponseDto] })
  @Get(':id/checklist')
  getChecklist(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.service.getChecklist(req.userId, id);
  }

  @ApiOperation({ summary: 'Add a custom ad-hoc checklist item to a booking' })
  @Post(':id/checklist')
  addChecklistItem(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() dto: CreateChecklistItemDto,
  ) {
    return this.service.addChecklistItem(
      req.userId,
      id,
      dto.label,
      dto.requiredForStatus ?? null,
      dto.dueDate ?? null,
      dto.concern ?? null,
    );
  }

  @ApiOperation({
    summary: 'Get the "Remind me about" reminders applicable to a concern for a booking',
  })
  @ApiResponse({ status: 200, type: [ApplicableReminderResponseDto] })
  @Get(':id/checklist/reminders')
  getApplicableReminders(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query() query: RemindersQueryDto,
  ) {
    return this.service.getApplicableReminders(req.userId, id, query.concern);
  }

  @ApiOperation({
    summary: 'Turn a system reminder on for a booking (un-skip, or on-demand seed if absent)',
  })
  @Post(':id/checklist/reminders/:key/enable')
  enableReminder(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('key') key: string,
  ) {
    return this.service.enableReminder(req.userId, id, key);
  }

  @ApiOperation({ summary: 'Update a checklist item state (tick, un-tick, or skip/opt-out)' })
  @ApiResponse({ status: 200, type: [BookingChecklistItemResponseDto] })
  @Patch(':id/checklist/:itemId')
  updateChecklistItem(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() dto: UpdateChecklistItemDto,
  ) {
    return this.service.updateChecklistItem(req.userId, id, itemId, dto.state);
  }

  @ApiOperation({ summary: 'Get the music form config for a booking' })
  @Get(':id/music-form-config')
  getMusicFormConfig(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.service.getMusicFormConfig(req.userId, id);
  }

  @ApiOperation({ summary: 'Get the music form response for a booking' })
  @Get(':id/music-form-response')
  getMusicFormResponse(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.service.getMusicFormResponse(req.userId, id);
  }

  @ApiOperation({ summary: 'Create or replace the music form config for a booking' })
  @Put(':id/music-form-config')
  upsertMusicFormConfig(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() dto: UpsertMusicFormConfigDto,
  ) {
    return this.service.upsertMusicFormConfig(req.userId, id, dto);
  }

  @ApiOperation({
    summary: 'Publish the music form (save the latest config and make it visible on the client portal)',
  })
  @ApiResponse({ status: 201, description: 'Config saved and published' })
  @Post(':id/music-form-config/publish')
  publishMusicFormConfig(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() dto: UpsertMusicFormConfigDto,
  ) {
    return this.service.publishMusicFormConfig(req.userId, id, dto);
  }

  @ApiOperation({ summary: 'Un-publish the music form (return it to draft; hidden from the client)' })
  @ApiResponse({ status: 201, description: 'Config un-published (back to draft)' })
  @Post(':id/music-form-config/unpublish')
  unpublishMusicFormConfig(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.service.unpublishMusicFormConfig(req.userId, id);
  }

  @ApiOperation({ summary: 'Remove the music form config for a booking' })
  @ApiResponse({ status: 200, description: 'Config deleted' })
  @Delete(':id/music-form-config')
  deleteMusicFormConfig(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.service.deleteMusicFormConfig(req.userId, id);
  }

  @ApiOperation({ summary: 'Apply a package template to a booking (creates a booking-owned Package snapshot)' })
  @ApiResponse({
    status: 201,
    description:
      'The updated booking plus an optional music-form suggestion (the template\'s key moments/genres) when the form is on — offered, never auto-applied (ADR-0046).',
  })
  @Post(':id/packages')
  applyPackageTemplate(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() dto: ApplyPackageTemplateDto,
  ) {
    return this.service.applyPackageTemplate(req.userId, id, dto.packageTemplateId);
  }

  @ApiOperation({ summary: 'Rename or re-icon a booking-owned Package (does not affect its source template)' })
  @ApiResponse({ status: 200, type: BookingResponseDto, description: 'Updated booking' })
  @ApiResponse({ status: 404, description: 'Booking or applied package not found.' })
  @Patch(':id/packages/:packageId')
  updatePackage(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('packageId') packageId: string,
    @Body() dto: UpdateBookingPackageDto,
  ) {
    return this.service.updatePackage(req.userId, id, packageId, dto);
  }

  @ApiOperation({ summary: 'Remove a booking-owned Package, orphaning its sets to ungrouped' })
  @Delete(':id/packages/:packageId')
  @HttpCode(204)
  removePackage(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('packageId') packageId: string,
  ) {
    return this.service.removePackage(req.userId, id, packageId);
  }

  @ApiOperation({ summary: 'Switch the Lineup assigned to one booking-owned Package' })
  @ApiResponse({ status: 200, type: BookingResponseDto, description: 'Updated booking' })
  @ApiResponse({ status: 400, description: 'The lineup choice does not match its required id.' })
  @ApiResponse({ status: 404, description: 'Booking, package, lineup, or lineup template not found.' })
  @Patch(':id/packages/:packageId/lineup')
  setPackageLineup(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('packageId') packageId: string,
    @Body() dto: SetPackageLineupDto,
  ) {
    assertBandMembersEnabled();
    return this.service.setPackageLineup(req.userId, id, packageId, dto);
  }

  @ApiOperation({ summary: 'Apply a lineup template to a booking, targeting a set of segments (creates chairs)' })
  @ApiResponse({ status: 201, type: BookingResponseDto, description: 'Updated booking' })
  @ApiResponse({ status: 404, description: 'Booking, lineup template, or package not found.' })
  @Post(':id/lineups')
  applyLineupTemplate(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() dto: ApplyLineupTemplateDto,
  ) {
    assertBandMembersEnabled();
    return this.service.applyLineupTemplate(req.userId, id, dto);
  }

  @ApiOperation({ summary: "Set which segments a Lineup plays, leaving its chairs untouched" })
  @ApiResponse({ status: 200, type: BookingResponseDto, description: 'Updated booking' })
  @ApiResponse({ status: 404, description: 'Booking, lineup, or package not found.' })
  @Patch(':id/lineups/:lineupId')
  setLineupSegments(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('lineupId') lineupId: string,
    @Body() dto: UpdateLineupSegmentsDto,
  ) {
    assertBandMembersEnabled();
    return this.service.setLineupSegments(req.userId, id, lineupId, dto);
  }

  @ApiOperation({ summary: 'Remove a Lineup from a booking, with its chairs' })
  @ApiResponse({ status: 200, type: BookingResponseDto, description: 'Updated booking' })
  @ApiResponse({ status: 404, description: 'Booking or lineup not found.' })
  @Delete(':id/lineups/:lineupId')
  removeLineup(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('lineupId') lineupId: string,
  ) {
    assertBandMembersEnabled();
    return this.service.removeLineup(req.userId, id, lineupId);
  }

  @ApiOperation({ summary: 'Add a chair (a vacant seat in a Lineup) to a booking' })
  @ApiResponse({ status: 404, description: 'Booking or lineup not found.' })
  @Post(':id/chairs')
  addChair(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() dto: CreateChairDto,
  ) {
    assertBandMembersEnabled();
    return this.service.addChair(req.userId, id, dto);
  }

  @ApiOperation({ summary: 'Update a chair (role, order, or re-parent to a different Lineup)' })
  @Patch(':id/chairs/:chairId')
  updateChair(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('chairId') chairId: string,
    @Body() dto: UpdateChairDto,
  ) {
    assertBandMembersEnabled();
    return this.service.updateChair(req.userId, id, chairId, dto);
  }

  @ApiOperation({ summary: 'Remove a chair from a booking' })
  @Delete(':id/chairs/:chairId')
  @HttpCode(204)
  removeChair(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('chairId') chairId: string,
  ) {
    assertBandMembersEnabled();
    return this.service.deleteChair(req.userId, id, chairId);
  }

  @ApiOperation({ summary: 'Fill or vacate a chair — assignment sets a field, never creates or destroys the chair row' })
  @ApiResponse({ status: 404, description: 'Booking, chair, or contact not found.' })
  @Patch(':id/chairs/:chairId/assign')
  assignChair(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('chairId') chairId: string,
    @Body() dto: AssignChairDto,
  ) {
    assertBandMembersEnabled();
    return this.service.assignChair(req.userId, id, chairId, dto);
  }

  @ApiOperation({ summary: 'Update a band member — status, session fee, or the isSelf flag' })
  @ApiResponse({ status: 404, description: 'Booking or band member not found.' })
  @Patch(':id/band-members/:memberId')
  updateBandMember(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @Body() dto: UpdateBandMemberDto,
  ) {
    assertBandMembersEnabled();
    return this.service.updateBandMember(req.userId, id, memberId, dto);
  }

  @ApiOperation({ summary: 'Soft-remove a band member — vacates their chairs, does not delete the roster row' })
  @Delete(':id/band-members/:memberId')
  @HttpCode(204)
  removeBandMember(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('memberId') memberId: string,
  ) {
    assertBandMembersEnabled();
    return this.service.removeBandMember(req.userId, id, memberId);
  }

  @ApiOperation({ summary: 'Add a performance set to a booking' })
  @Post(':id/sets')
  addSet(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() dto: CreateSetDto,
  ) {
    return this.service.addSet(req.userId, id, dto);
  }

  @ApiOperation({ summary: 'Update a performance set' })
  @Patch(':id/sets/:setId')
  updateSet(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('setId') setId: string,
    @Body() dto: UpdateSetDto,
  ) {
    return this.service.updateSet(req.userId, id, setId, dto);
  }

  @ApiOperation({ summary: 'Remove a performance set from a booking' })
  @Delete(':id/sets/:setId')
  @HttpCode(204)
  deleteSet(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('setId') setId: string,
  ) {
    return this.service.deleteSet(req.userId, id, setId);
  }
}
