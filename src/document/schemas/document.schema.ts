import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document as MongooseDocument, Types } from 'mongoose';

@Schema({ timestamps: true })
export class DocumentEntity extends MongooseDocument {
    @Prop({ required: true })
    filename: string;

    @Prop()
    mimetype: string;

    @Prop()
    size: number;

    @Prop({ required: true })
    text: string;

    @Prop({ default: 'pending' })
    status: 'pending' | 'analyzed' | 'failed';

    @Prop()
    summary?: string;

    @Prop([String])
    highlights?: string[];

    @Prop()
    category?: string;
}

export const DocumentSchema = SchemaFactory.createForClass(DocumentEntity);
