<?php
require_once __DIR__ . '/../includes/user_layout.php';

render_header('Exams & Events', 'exams');
?>

<!-- Add Exam/Event Form -->
<details class="card collapsible-card">
    <summary class="section-title">
        <i class="fa-solid fa-plus-circle"></i> Add Exam or Event
    </summary>
    <form id="examForm">
        <div class="form-group">
            <span class="field-label" id="examTypeLabel">Type</span>
            <div class="seg-control" role="radiogroup" aria-labelledby="examTypeLabel">
                <label class="seg-option">
                    <input type="radio" name="examType" id="examTypeExam" value="exam" checked />
                    <span><i class="fa-solid fa-graduation-cap"></i> Exam</span>
                </label>
                <label class="seg-option">
                    <input type="radio" name="examType" id="examTypeEvent" value="event" />
                    <span><i class="fa-solid fa-flag"></i> Event</span>
                </label>
            </div>
        </div>

        <div class="form-group" id="examNameGroup">
            <label for="examName">Exam name <span class="required">*</span></label>
            <input type="text" id="examName" placeholder="e.g. Midterm, Final, Pre-Board" required />
        </div>

        <div class="form-group">
            <label for="examSubject"><span id="examSubjectLabelText">Subject</span> <span class="required">*</span></label>
            <input type="text" id="examSubject" placeholder="e.g. Physics, Chemistry, Mathematics" required />
        </div>

        <div class="form-group">
            <label for="examDate"><span id="examDateLabelText">Exam date</span> <span class="required">*</span></label>
            <input type="date" id="examDate" class="date-input" required />
        </div>

        <div class="form-group">
            <label for="examTime"><span id="examTimeLabelText">Exam time</span> <span class="required">*</span></label>
            <input type="time" id="examTime" required />
        </div>

        <div class="form-group">
            <span class="field-label" id="examTopicsLabel">Topics</span>
            <div class="seg-control" role="radiogroup" aria-labelledby="examTopicsLabel">
                <label class="seg-option">
                    <input type="radio" name="examTopics" id="examTopicsOn" value="on" checked />
                    <span>On</span>
                </label>
                <label class="seg-option">
                    <input type="radio" name="examTopics" id="examTopicsOff" value="off" />
                    <span>Off</span>
                </label>
            </div>
        </div>

        <button type="submit" class="btn btn-primary btn-full" id="addExamBtn">
            <i class="fa-solid fa-plus"></i> <span id="examSubmitBtnText">Create exam plan</span>
        </button>
    </form>
</details>

<!-- Search Bar -->
<div class="form-group" style="margin-bottom: 0.85rem;">
    <input type="text" id="searchExam" placeholder="Search exams and events..." style="border-radius: 20px; padding-left: 1rem;" />
</div>

<!-- Type Filter -->
<div class="filter-tabs">
    <button type="button" class="filter-tab active" data-filter="all">All</button>
    <button type="button" class="filter-tab" data-filter="exam">Exams</button>
    <button type="button" class="filter-tab" data-filter="event">Events</button>
</div>

<!-- Exam List Container -->
<div id="examList">
    <div class="card skeleton" style="height: 200px; margin-bottom: 1rem;"></div>
    <div class="card skeleton" style="height: 200px; margin-bottom: 1rem;"></div>
</div>

<!-- Edit Exam/Event Modal -->
<div class="modal-overlay" id="editModal" style="display:none">
    <div class="modal">
        <div class="modal-header">
            <h3><i class="fa-solid fa-pen"></i> <span id="editModalTitleText">Edit Exam</span></h3>
            <button class="modal-close" id="modalClose"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <form id="editExamForm">
            <input type="hidden" id="editExamId" />

            <div class="form-group">
                <span class="field-label">Type</span>
                <span class="badge badge-type" id="editExamTypeBadge" title="The type can't be changed">
                    <i class="fa-solid fa-graduation-cap" id="editExamTypeIcon"></i>
                    <span id="editExamTypeText">Exam</span>
                </span>
            </div>

            <div class="form-group" id="editExamNameGroup">
                <label for="editExamName">Exam name <span class="required">*</span></label>
                <input type="text" id="editExamName" required />
            </div>

            <div class="form-group">
                <label for="editExamSubject"><span id="editExamSubjectLabelText">Subject</span> <span class="required">*</span></label>
                <input type="text" id="editExamSubject" required />
            </div>

            <div class="form-group">
                <label for="editExamDate"><span id="editExamDateLabelText">Exam date</span> <span class="required">*</span></label>
                <input type="date" id="editExamDate" required />
            </div>

            <div class="form-group">
                <label for="editExamTime"><span id="editExamTimeLabelText">Exam time</span> <span class="required">*</span></label>
                <input type="time" id="editExamTime" required />
            </div>

            <div class="form-group">
                <span class="field-label" id="editExamTopicsLabel">Topics</span>
                <div class="seg-control" role="radiogroup" aria-labelledby="editExamTopicsLabel">
                    <label class="seg-option">
                        <input type="radio" name="editExamTopics" id="editTopicsOn" value="on" checked />
                        <span>On</span>
                    </label>
                    <label class="seg-option">
                        <input type="radio" name="editExamTopics" id="editTopicsOff" value="off" />
                        <span>Off</span>
                    </label>
                </div>
            </div>

            <div style="display:flex;gap:.5rem">
                <button type="button" class="btn btn-ghost" id="modalCancel">Cancel</button>
                <button type="submit" class="btn btn-primary" style="flex:1" id="saveExamBtn">
                    <i class="fa-solid fa-floppy-disk"></i> <span id="saveExamBtnText">Save Changes</span>
                </button>
            </div>
        </form>
    </div>
</div>

<!-- Edit Topic Modal -->
<div class="modal-overlay" id="editTopicModal" style="display:none">
    <div class="modal">
        <div class="modal-header">
            <h3><i class="fa-solid fa-pen"></i> Edit Topic</h3>
            <button class="modal-close" id="editTopicModalClose"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <form id="editTopicForm">
            <input type="hidden" id="editTopicId" />
            <input type="hidden" id="editTopicExamId" />
            <div class="form-group">
                <label for="editTopicText">Topic <span class="required">*</span></label>
                <input type="text" id="editTopicText" required />
            </div>
            <div style="display:flex;gap:.5rem">
                <button type="button" class="btn btn-ghost" id="editTopicModalCancel">Cancel</button>
                <button type="submit" class="btn btn-primary" style="flex:1" id="saveTopicBtn">
                    <i class="fa-solid fa-floppy-disk"></i> <span id="saveTopicBtnText">Save Changes</span>
                </button>
            </div>
        </form>
    </div>
</div>

<?php 
render_footer('exams.js'); 
?>