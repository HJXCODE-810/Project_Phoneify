const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    phoneId: { type: mongoose.Schema.Types.ObjectId, ref: 'Phone' },
    buyPriceAtOrder: { type: Number, min: 0 },
    executiveId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    isTradeIn: { type: Boolean, default: false },
    // Admin-only operational notes; never drive order approval, pricing or stock.
    lifecycleEvents: {
      type: [{
        _id: false,
        stage: { type: String, enum: ['payout-demo', 'refurbishing', 'refurbished', 'qc-passed'], required: true },
        recordedAt: { type: Date, required: true },
        recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      }],
      default: undefined,
      select: false,
    },
    // Purchase-only delivery window. No visit date is assigned at checkout.
    deliverySchedule: {
      dueDateKey: String,
      dateKey: String,
      tentativeTime: String,
      scheduledAt: Date,
      startedAt: Date,
    },
    deliveryAddress: { type: String, trim: true },
    tradeInDetails: {
      model: { type: String, trim: true },
      storage: { type: String, trim: true },
      batteryReplaced: { type: Boolean, default: false },
      screenDamage: { type: Boolean, default: false },
      bodyDamage: { type: Boolean, default: false },
      basePrice: { type: Number, min: 0 },
      calculatedPrice: { type: Number, min: 0 },
      customerName: { type: String, trim: true },
      pickupAddress: { type: String, trim: true },
      contactEmail: { type: String, trim: true, lowercase: true },
      workflow: { type: String, enum: ['legacy', 'sell-phone-v2'], default: 'legacy' },
      deviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'SellDevice' },
      variantId: { type: mongoose.Schema.Types.ObjectId },
      approxPrice: { type: Number, min: 0 },
      // PRICE LIFECYCLE: 3-stage price approval flow
      priceApproval: {
        beforeVisitPrice: { type: Number, min: 0 }, // Initial calculated/approx price
        afterVisitPrice: { type: Number, min: 0 }, // Price after executive inspection
        finalApprovedPrice: { type: Number, min: 0 }, // Price after admin approval
        approvalStatus: { 
          type: String,
          enum: ['pending', 'offer-sent', 'customer-agreed', 'approved', 'rejected', 'declined'],
          default: 'pending'
        },
        submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Executive who submitted afterVisitPrice
        offerSentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        offerSentAt: { type: Date },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reviewedAt: { type: Date },
        approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Admin who approved
        submittedAt: { type: Date },
        approvedAt: { type: Date },
        rejectionNotes: { type: String, trim: true },
        executiveNotes: { type: String, trim: true },
      },
      questionAnswers: [
        {
          questionKey: { type: String, trim: true },
          optionKey: { type: String, trim: true },
          questionTitle: { type: String, trim: true },
          label: { type: String, trim: true },
          deduction: { type: Number, min: 0 },
        },
      ],
      accessories: [{ type: String, trim: true }],
      payoutMethod: { type: String, trim: true },
      preferredSlot: { type: String, trim: true },
      notes: { type: String, trim: true },
      rawAnswers: { type: mongoose.Schema.Types.Mixed },
      conditionRuleSnapshot: { type: [mongoose.Schema.Types.Mixed], default: [] },
      declaredImeiSkipped: { type: Boolean },
      declaredImeiNumber: { type: String, trim: true, maxlength: 15 },
      // PICKUP SLOT MANAGEMENT
      pickupSlot: {
        date: { type: Date }, // Scheduled pickup date
        selectedAt: { type: Date, default: Date.now },
        executiveConfirmedAt: { type: Date },
      },
      schedule: {
        state: { type: String, enum: ['needs-admin-review', 'assigned', 'completed', 'cancelled'] },
        dateKey: { type: String },
        priority: { type: Boolean, default: false },
        priorityReason: { type: String, trim: true },
        exceptionReason: { type: String, trim: true },
        assignmentHistory: [{
          executiveId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
          dateKey: { type: String },
          assignedAt: { type: Date },
          assignedBy: { type: String, enum: ['system', 'admin'] },
          reason: { type: String, trim: true },
        }],
      },
      submissionKey: { type: String, trim: true },
      slotUpdates: [
        {
          previousDate: { type: Date },
          newDate: { type: Date, required: true },
          updatedBy: { type: String, enum: ['customer', 'executive', 'admin'], required: true },
          reason: { type: String, trim: true },
          updatedAt: { type: Date, default: Date.now },
          executiveNotifiedAt: { type: Date },
        }
      ],
      // CANCELLATION REQUEST
      cancellationRequest: {
        status: { type: String, enum: ['none', 'requested', 'approved', 'rejected'], default: 'none' },
        requestedBy: { type: String, enum: ['customer', 'executive'], trim: true }, // who initiated
        reason: { type: String, trim: true },
        requestedAt: { type: Date },
        approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Admin who approved
        approvedAt: { type: Date },
        rejectionNotes: { type: String, trim: true },
      },
      verification: {
        imeiNumber: { type: String, trim: true },
        imeiMatchesDeclared: { type: Boolean },
        imeiMismatchReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        imeiMismatchReviewedAt: { type: Date },
        imeiSkipReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        imeiSkipReviewedAt: { type: Date },
        conditionMatchesDeclared: { type: Boolean },
        actualAnswers: { type: mongoose.Schema.Types.Mixed },
        actualQuestionAnswers: [
          {
            questionKey: { type: String, trim: true },
            optionKey: { type: String, trim: true },
            questionTitle: { type: String, trim: true },
            label: { type: String, trim: true },
            deduction: { type: Number, min: 0 },
            penaltyType: { type: String, enum: ['flat', 'percent'] },
            penaltyValue: { type: Number, min: 0 },
          },
        ],
        verifiedAt: { type: Date },
        verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        actualConditionNotes: { type: String, trim: true },
        additionalDamages: [{ type: String, trim: true }],
        revisedPrice: { type: Number, min: 0 },
        customerResponse: { type: String, enum: ['pending', 'accepted', 'rejected', 'negotiating'], default: 'pending' },
        customerResponseAt: { type: Date },
      },
      // ID DOCUMENT (AADHAR) UPLOAD
      idDocument: {
        haveId: { type: Boolean, default: false },
        idUrl: { type: String, trim: true },
        uploadedAt: { type: Date },
        idType: { type: String, enum: ['aadhar', 'pan', 'driving-license', 'other'], default: 'aadhar' },
        verifiedByAdmin: { type: Boolean, default: false },
        adminNotes: { type: String, trim: true },
      },
      negotiation: {
        isActive: { type: Boolean, default: false },
        status: { 
          type: String, 
          enum: ['none', 'customer-proposed', 'admin-reviewing', 'admin-countered', 'agreed', 'rejected'], 
          default: 'none' 
        },
        history: [
          {
            offeredBy: { type: String, enum: ['customer', 'admin'], required: true },
            amount: { type: Number, min: 0, required: true },
            notes: { type: String, trim: true },
            offeredAt: { type: Date, default: Date.now },
            respondedAt: { type: Date },
            response: { type: String, enum: ['pending', 'accepted', 'countered', 'rejected'] },
          }
        ],
        finalAgreedAmount: { type: Number, min: 0 },
        agreedAt: { type: Date },
      },
    },
    quoteStatus: {
      type: String,
      enum: ['pending', 'accepted', 'declined'],
      default: 'pending',
    },
    status: {
      type: String,
      enum: ['pending', 'assigned', 'picked-up', 'in-verification', 'awaiting-customer-approval', 'awaiting-final-approval', 'completed', 'delivered', 'cancelled', 'cancelled-by-customer'],
      default: 'pending',
    },
  },
  { timestamps: true, optimisticConcurrency: true }
);

orderSchema.index(
  { customerId: 1, 'tradeInDetails.submissionKey': 1 },
  { unique: true, partialFilterExpression: { 'tradeInDetails.submissionKey': { $type: 'string' } } }
);

module.exports = mongoose.model('Order', orderSchema);
