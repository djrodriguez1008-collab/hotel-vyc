
const mongoose = require('mongoose');

const habitacionSchema = new mongoose.Schema(
  {
    numero: {
      type: Number,
      required: true,
      unique: true,
      min: 1
    },

    tipo: {
      type: String,
      required: true,
      enum: ['individual', 'doble', 'familiar', 'suite']
    },

    capacidad: {
      type: Number,
      required: true,
      min: 1,
      max: 4
    },

    precioPorNoche: {
      type: Number,
      required: true,
      min: 0
    },

    descripcion: {
      type: String,
      trim: true,
      default: ''
    },

    disponible: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true,
    collection: 'habitaciones'
  }
);

module.exports = mongoose.model(
  'Habitacion',
  habitacionSchema
);
