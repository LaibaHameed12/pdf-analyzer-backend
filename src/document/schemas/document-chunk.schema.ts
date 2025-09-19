import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document as MongooseDocument, Types } from 'mongoose';

@Schema({ timestamps: true, collection: 'document_chunks' })
export class DocumentChunk extends MongooseDocument {
    @Prop({ type: Types.ObjectId, ref: 'DocumentEntity', required: true })
    documentId: Types.ObjectId;

    @Prop({ required: true })
    text: string;

    @Prop({ type: [Number], index: '2dsphere' }) 
    embedding: number[];
}

export const DocumentChunkSchema = SchemaFactory.createForClass(DocumentChunk);
