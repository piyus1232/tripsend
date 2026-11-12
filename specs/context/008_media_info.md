# Overview
Currently the issue is when user uploads any media ie photos or videos we store them into r2 directly but in this tripsend doesn't know about any media details i.e their size,width,duration,format name. so this is a limitation for our next upcoming reel generator feature.



# Requirements
1. For this we need to extend our exiting trip media table to add fields like:

trip_media: 
width, 
height, 
durationMs, 
rotation, 
thumbnailKey, 
previewKey.
processingStatus
processedAt

2. Secondly we need to install ffmpeg ffprobe 


# Plan

Plan is to make a flow inside trip media where after user uploads any media we can enqueue a background job for taking and storing media information using ffmpeg,ffprobe. steps can include like this.

1.When user uploads media it is stored originally in R2.
2.after storing complete we can create background job using our pg boss infra
3.then Media worker processes file

Download original → FFprobe → thumbnail → proxy

4.Upload generated assets to R2

Save metadata and object keys in PostgreSQL

Note: Don't immediately start modifying the database.

Follow this order:
1. Inspect our existing infrastructure
   
   Understand trip_media, R2, upload completion and your ZIP export pg-boss job.
2. Install FFmpeg and FFprobe
   
   Verify that both commands work on your development machine and deployment server.
3. Experiment with one image and one video
   
   Extract dimensions, duration and rotation. Generate one thumbnail and one proxy.
4. Design the database migration
   
   Add metadata and processing status fields.
5. Implement the background worker
   
   Connect upload completion to the processing job and save generated assets to R2.
6. Backfill your existing eight files
   
   Run the same processing pipeline for media already uploaded.

# Scope
When someone uploads a photo or video to TripSend, our backend should automatically produce its metadata, thumbnail and preview proxy without slowing down the upload.

That's the foundation for the reel generator, and it will also improve your existing gallery and lightbox.

all the othe things except this are out of scope for now

